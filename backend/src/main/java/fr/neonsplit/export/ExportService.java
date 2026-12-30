package fr.neonsplit.export;

import fr.neonsplit.analysis.Workspace;
import fr.neonsplit.graph.CodeGraph;
import fr.neonsplit.proposals.ProposalEngine;
import jakarta.annotation.PreDestroy;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.openrewrite.InMemoryExecutionContext;
import org.openrewrite.internal.InMemoryLargeSourceSet;
import org.openrewrite.text.FindAndReplace;
import org.openrewrite.text.PlainTextParser;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.text.Normalizer;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

@Service
public class ExportService {
    public record Verification(String serviceId, String serviceName, String status, String detail) {}
    public record Status(UUID id, String state, String message, List<Verification> services) {}
    private static class Job {
        final UUID id = UUID.randomUUID();
        final UUID owner;
        final Instant created = Instant.now();
        volatile String state = "QUEUED";
        volatile String message = "Export en attente.";
        volatile List<Verification> services = List.of();
        volatile byte[] archive;
        Job(UUID owner) { this.owner = owner; }
        Status status() { return new Status(id, state, message, services); }
    }

    private final CompilerQueue compiler;
    private final ObjectMapper json;
    private final Map<UUID, Job> jobs = new ConcurrentHashMap<>();
    private final ThreadPoolExecutor executor = new ThreadPoolExecutor(1, 1, 0, TimeUnit.SECONDS,
            new ArrayBlockingQueue<>(2), Thread.ofVirtual().name("export-", 0).factory());

    public ExportService(CompilerQueue compiler, ObjectMapper json) {
        this.compiler = compiler;
        this.json = json;
    }

    public Status start(UUID owner, Workspace workspace, ProposalEngine.Scenario scenario) {
        if (scenario.services().isEmpty()) throw new ResponseStatusException(HttpStatus.CONFLICT, "Aucun service à exporter.");
        jobs.values().removeIf(job -> job.created.isBefore(Instant.now().minusSeconds(3600)));
        Job job = new Job(owner);
        jobs.put(job.id, job);
        try {
            executor.execute(() -> build(job, workspace, scenario));
        } catch (java.util.concurrent.RejectedExecutionException busy) {
            jobs.remove(job.id);
            throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "La file d’export est pleine.");
        }
        return job.status();
    }

    public Status status(UUID owner, UUID id) { return find(owner, id).status(); }

    public byte[] download(UUID owner, UUID id) {
        Job job = find(owner, id);
        if (job.archive == null) throw new ResponseStatusException(HttpStatus.CONFLICT, "L’export n’est pas prêt.");
        return job.archive;
    }

    private Job find(UUID owner, UUID id) {
        Job job = jobs.get(id);
        if (job == null || !job.owner.equals(owner)) throw new ResponseStatusException(HttpStatus.NOT_FOUND, "Export introuvable.");
        return job;
    }

    private void build(Job job, Workspace workspace, ProposalEngine.Scenario scenario) {
        job.state = "BUILDING";
        List<Verification> checks = new ArrayList<>();
        try {
            Map<String, byte[]> files = new LinkedHashMap<>();
            SpringContracts contracts = new SpringContracts(workspace.sources());
            add(files, "appels-interservices.json", callInventory(workspace, scenario));
            for (var node : workspace.graph().nodes()) {
                if (node.bootstrap() && !scenario.assignment().containsKey(node.id())) {
                    String path = node.source().file();
                    add(files, "originaux/" + path, workspace.sources().get(path));
                }
            }
            for (var service : scenario.services()) {
                job.message = "Préparation et compilation isolée de " + service.name() + "…";
                Map<String, String> sourceFiles = sourceFiles(workspace, service);
                String mainPackage = "fr.neonsplit.generated." + service.id().replace('-', '_');
                String packages = workspace.report().types().stream()
                        .filter(type -> service.types().contains(type.id()) && !type.packageName().isEmpty())
                        .map(type -> "\"" + type.packageName() + "\"").distinct().sorted()
                        .collect(java.util.stream.Collectors.joining(", "));
                String scanning = packages.isEmpty() ? "" : "(scanBasePackages = {" + packages + "})";
                String persistenceImports = packages.isEmpty() ? ""
                        : "import org.springframework.boot.persistence.autoconfigure.EntityScan;\n"
                        + "import org.springframework.data.jpa.repository.config.EnableJpaRepositories;\n";
                String persistence = packages.isEmpty() ? "" : "@EntityScan(basePackages = {" + packages + "})\n"
                        + "@EnableJpaRepositories(basePackages = {" + packages + "})\n";
                String main = "package __NEONSPLIT_PACKAGE__;\n\n"
                        + "import org.springframework.boot.SpringApplication;\n"
                        + "import org.springframework.boot.autoconfigure.SpringBootApplication;\n" + persistenceImports + "\n"
                        + "@SpringBootApplication" + scanning + "\n" + persistence + "public class ServiceApplication {\n"
                        + "    public static void main(String[] args) {\n"
                        + "        SpringApplication.run(ServiceApplication.class, args);\n    }\n}\n";
                sourceFiles.put(mainPackage.replace('.', '/') + "/ServiceApplication.java", rewriteBootstrap(main, mainPackage));
                CompilerQueue.Result result = compiler.compile(sourceFiles);
                checks.add(new Verification(service.id(), service.name(), result.status(), result.detail()));
                job.services = List.copyOf(checks);
                String root = service.id() + "/";
                add(files, root + "pom.xml", servicePom(service.id()));
                add(files, root + "Dockerfile", dockerfile());
                for (var entry : sourceFiles.entrySet()) add(files, root + "src/main/java/" + entry.getKey(), entry.getValue());
                add(files, root + "src/main/resources/application.yml", "server:\n  port: 8080\n");
                add(files, root + "openapi.json", openapi(workspace.graph(), scenario, service, contracts));
            }
            add(files, "api-gateway/pom.xml", gatewayPom());
            add(files, "api-gateway/Dockerfile", dockerfile());
            add(files, "api-gateway/src/main/java/fr/neonsplit/gateway/GatewayApplication.java",
                    "package fr.neonsplit.gateway;\nimport org.springframework.boot.SpringApplication;\n"
                    + "import org.springframework.boot.autoconfigure.SpringBootApplication;\n"
                    + "@SpringBootApplication public class GatewayApplication { public static void main(String[] args) {"
                    + "SpringApplication.run(GatewayApplication.class, args); } }\n");
            add(files, "api-gateway/src/main/resources/application.yml", gatewayRoutes(workspace.graph(), scenario));
            add(files, "docker-compose.yml", compose(scenario));
            List<String> manual = manualTasks(workspace, scenario, checks);
            add(files, "RAPPORT-MIGRATION.txt", String.join("\n", manual));
            files.put("rapport-migration.pdf", pdf(manual));
            ByteArrayOutputStream buffer = new ByteArrayOutputStream();
            try (ZipOutputStream zip = new ZipOutputStream(buffer)) {
                for (var file : files.entrySet()) {
                    ZipEntry entry = new ZipEntry(file.getKey());
                    entry.setTime(0);
                    zip.putNextEntry(entry);
                    zip.write(file.getValue());
                    zip.closeEntry();
                }
            }
            job.archive = buffer.toByteArray();
            job.message = "Export prêt. Les tâches manuelles figurent dans le rapport.";
            job.state = "READY";
        } catch (Exception error) {
            job.message = "L’export a échoué pendant la préparation des projets.";
            job.state = "FAILED";
        }
    }

    private Map<String, String> sourceFiles(Workspace workspace, ProposalEngine.Service service) {
        Map<String, String> result = new LinkedHashMap<>();
        Map<String, String> seen = new LinkedHashMap<>();
        for (var type : workspace.report().types()) {
            if (!service.types().contains(type.id())) continue;
            String file = type.source().file();
            if (seen.containsKey(file)) continue;
            String name = file.substring(file.lastIndexOf('/') + 1);
            String destination = (type.packageName().isEmpty() ? "" : type.packageName().replace('.', '/') + "/") + name;
            if (result.containsKey(destination)) throw new IllegalArgumentException("Sources dupliquées");
            String content = workspace.sources().get(file);
            if (content != null) {
                result.put(destination, content);
                seen.put(file, destination);
            }
        }
        return result;
    }

    String callInventory(Workspace workspace, ProposalEngine.Scenario scenario) {
        List<Map<String, Object>> sites = new ArrayList<>();
        for (var type : workspace.report().types()) {
            String from = scenario.assignment().get(type.id());
            if (from == null) continue;
            for (var method : type.methods()) for (var call : method.calls()) {
                if (call.targetTypeId() == null || call.target() == null) continue;
                String to = scenario.assignment().get(call.targetTypeId());
                if (to == null || from.equals(to)) continue;
                sites.add(Map.of("serviceSource", from, "serviceCible", to,
                        "appelant", type.qualifiedName() + "." + method.signature(),
                        "cible", call.target(), "source", call.source()));
            }
        }
        return json.writerWithDefaultPrettyPrinter().writeValueAsString(Map.of("appels", sites,
                "statut", "Sites Java résolus. Choisir et valider un contrat, la sécurité et les règles de reprise pour chaque échange."));
    }

    private String openapi(CodeGraph graph, ProposalEngine.Scenario scenario, ProposalEngine.Service service, SpringContracts contracts) {
        Map<String, Object> paths = new LinkedHashMap<>();
        for (var node : graph.nodes()) {
            if (node.kind() != CodeGraph.Kind.ENDPOINT || !service.id().equals(scenario.assignment().get(node.parentId()))) continue;
            if (node.httpMethod() == null || node.httpMethod().equals("ANY")) continue;
            @SuppressWarnings("unchecked")
            Map<String, Object> operations = (Map<String, Object>) paths.computeIfAbsent(node.httpPath(), ignored -> new LinkedHashMap<>());
            String verb = node.httpMethod().toLowerCase(Locale.ROOT);
            var candidate = contracts.operation(node);
            if (operations.containsKey(verb)) {
                operations.put(verb, Map.of("summary", "Plusieurs gestionnaires à départager",
                        "responses", Map.of("default", Map.of("description", "Résoudre la collision de routes")),
                        "x-neonsplit-collision", true, "parameters", candidate.getOrDefault("parameters", List.of())));
            } else operations.put(verb, candidate);
        }
        return json.writerWithDefaultPrettyPrinter().writeValueAsString(Map.of(
                "openapi", "3.0.3", "info", Map.of("title", service.name(), "version", "0.1.0"), "paths", paths));
    }

    private List<String> manualTasks(Workspace workspace, ProposalEngine.Scenario scenario, List<Verification> checks) {
        List<String> lines = new ArrayList<>();
        lines.add("NEONSPLIT - RAPPORT DE MIGRATION");
        lines.add("Statut : proposition de migration, validations manuelles en attente.");
        lines.add("Verification : javac 25 avec dependances prechargees, sans execution du code.");
        for (var check : checks) {
            lines.add(check.serviceName() + " : " + check.status());
            lines.add(check.detail());
        }
        lines.add("TACHES MANUELLES");
        for (var node : workspace.graph().nodes()) {
            if (node.bootstrap() && !scenario.assignment().containsKey(node.id()))
                lines.add("- Comparer les lanceurs generes au point d'entree conserve dans originaux/" + node.source().file() + ".");
        }
        lines.add("- Valider les frontieres metier et les classes attribuees aux services.");
        lines.add("- Completer les dependances Maven, versions, profils, modules et processeurs d'annotations.");
        lines.add("- Adapter les injections Spring et le component scan aux packages extraits.");
        lines.add("- Remplacer les appels entre services par des contrats reseau et gerer erreurs, delais et retries.");
        lines.add("- Revoir chaque signature et chaque site repertorie dans appels-interservices.json.");
        lines.add("- Verifier les types JSON, les annotations de serialisation et les parametres deduits des signatures Java.");
        var registered = new java.util.HashSet<String>();
        for (var endpoint : workspace.graph().nodes()) if (endpoint.kind() == CodeGraph.Kind.ENDPOINT) {
            if ("ANY".equals(endpoint.httpMethod()))
                lines.add("- Preciser les methodes HTTP pour " + endpoint.httpPath() + " avant son ajout au contrat OpenAPI.");
            else if (!registered.add(endpoint.label()))
                lines.add("- Resoudre la collision " + endpoint.label() + " dans " + endpoint.source().file() + ".");
        }
        lines.add("- Finaliser les contrats OpenAPI : parametres, schemas, reponses et securite.");
        lines.add("- Configurer la passerelle, verifier routes, methodes, authentification et collisions.");
        lines.add("- Definir la propriete des donnees, migrer schemas et donnees, puis traiter les entites partagees.");
        lines.add("- Reconcevoir les transactions distribuees, idempotence et coherence des donnees.");
        lines.add("- Migrer configuration, ressources, scripts, secrets, monitoring et politiques de deploiement.");
        lines.add("- Porter les tests, executer les tests de contrat, integration, securite et charge.");
        lines.add("- Preparer la bascule progressive, la reprise et le plan de retour arriere.");
        lines.add("- Examiner les references non resolues et les fichiers exclus de l'analyse.");
        lines.add("- Examiner les changements OpenRewrite du point d'entree genere et adapter les sources metier.");
        lines.add("- Les fichiers de configuration et les ressources du monolithe ne sont pas inclus automatiquement.");
        for (var type : workspace.report().types()) {
            for (var method : type.methods()) {
                for (var call : method.calls()) {
                    if (call.target() == null) {
                        lines.add("- Resoudre l'appel " + call.name() + " dans " + call.source().file()
                                + ":" + call.source().startLine() + ".");
                    }
                }
            }
        }
        for (var edge : workspace.graph().edges()) {
            if (edge.relation() == CodeGraph.Relation.CONTAINS) continue;
            String source = scenario.assignment().get(edge.source());
            String target = scenario.assignment().get(edge.target());
            if (source != null && target != null && !source.equals(target)) {
                lines.add("- Examiner la relation " + edge.relation() + " entre " + source + " et " + target
                        + " (" + edge.evidence().file() + ":" + edge.evidence().startLine() + ").");
            }
        }
        lines.addAll(workspace.report().limitations());
        return lines;
    }

    private byte[] pdf(List<String> lines) throws IOException {
        try (PDDocument document = new PDDocument(); ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            PDPageContentStream stream = null;
            int line = 0;
            for (String paragraph : lines) {
                String safe = Normalizer.normalize(paragraph, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                        .replaceAll("[^\\x20-\\x7E\\n]", "?");
                for (String sentence : safe.split("\\R")) {
                    String remaining = sentence;
                    do {
                        if (line % 50 == 0) {
                            if (stream != null) { stream.endText(); stream.close(); }
                            PDPage page = new PDPage();
                            document.addPage(page);
                            stream = new PDPageContentStream(document, page);
                            stream.beginText();
                            stream.setFont(new PDType1Font(Standard14Fonts.FontName.HELVETICA), 9);
                            stream.newLineAtOffset(44, 750);
                            stream.setLeading(14);
                        }
                        int count = Math.min(100, remaining.length());
                        if (remaining.length() > 100) {
                            int space = remaining.lastIndexOf(' ', 100);
                            if (space > 20) count = space;
                        }
                        stream.showText(remaining.substring(0, count));
                        stream.newLine();
                        remaining = remaining.substring(count).stripLeading();
                        line++;
                    } while (!remaining.isEmpty());
                }
            }
            if (stream != null) { stream.endText(); stream.close(); }
            document.save(output);
            return output.toByteArray();
        }
    }

    private void add(Map<String, byte[]> files, String path, String text) { files.put(path, text.getBytes(StandardCharsets.UTF_8)); }
    private String rewriteBootstrap(String template, String packageName) {
        var context = new InMemoryExecutionContext();
        var parsed = new PlainTextParser().parse(context, template).toList();
        var recipe = new FindAndReplace("__NEONSPLIT_PACKAGE__", packageName, false, true, false, false, null, true);
        var changes = recipe.run(new InMemoryLargeSourceSet(parsed), context).getChangeset().getAllResults();
        if (changes.size() != 1 || changes.getFirst().getAfter() == null) {
            throw new IllegalStateException("Echec de la preparation du point d'entree.");
        }
        return changes.getFirst().getAfter().printAll();
    }
    private String dockerfile() {
        return "FROM maven:3.9.15-eclipse-temurin-25 AS build\nWORKDIR /build\n"
                + "COPY pom.xml .\nCOPY src ./src\nRUN mvn -B -ntp -DskipTests -Dmaven.compiler.proc=none package\n"
                + "FROM eclipse-temurin:25-jre\nWORKDIR /app\nCOPY --from=build /build/target/*.jar app.jar\n"
                + "ENTRYPOINT [\"java\",\"-jar\",\"app.jar\"]\n";
    }
    private String servicePom(String id) {
        return pom(id, "<dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-webmvc</artifactId></dependency>"
                + "<dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-data-jpa</artifactId></dependency>"
                + "<dependency><groupId>org.postgresql</groupId><artifactId>postgresql</artifactId><scope>runtime</scope></dependency>"
                + "<dependency><groupId>com.h2database</groupId><artifactId>h2</artifactId><scope>runtime</scope></dependency>");
    }
    private String gatewayPom() {
        return pom("api-gateway", "<dependency><groupId>org.springframework.cloud</groupId>"
                + "<artifactId>spring-cloud-starter-gateway-server-webflux</artifactId><version>5.1.1</version></dependency>");
    }
    private String pom(String id, String dependencies) {
        return "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<project xmlns=\"http://maven.apache.org/POM/4.0.0\">"
                + "<modelVersion>4.0.0</modelVersion><parent><groupId>org.springframework.boot</groupId>"
                + "<artifactId>spring-boot-starter-parent</artifactId><version>4.2.1</version></parent>"
                + "<groupId>fr.neonsplit.generated</groupId><artifactId>" + id + "</artifactId><version>0.1.0</version>"
                + "<properties><java.version>25</java.version></properties><dependencies>" + dependencies + "</dependencies>"
                + "<build><plugins><plugin><groupId>org.springframework.boot</groupId>"
                + "<artifactId>spring-boot-maven-plugin</artifactId><configuration><mainClass>"
                + (id.equals("api-gateway") ? "fr.neonsplit.gateway.GatewayApplication"
                : "fr.neonsplit.generated." + id.replace('-', '_') + ".ServiceApplication")
                + "</mainClass></configuration></plugin></plugins></build></project>\n";
    }
    private String gatewayRoutes(CodeGraph graph, ProposalEngine.Scenario scenario) {
        StringBuilder result = new StringBuilder("server:\n  port: 8080\nspring:\n  cloud:\n    gateway:\n      server:\n        webflux:\n          routes:\n");
        int number = 0;
        for (var node : graph.nodes()) {
            if (node.kind() != CodeGraph.Kind.ENDPOINT || node.httpPath() == null) continue;
            String target = scenario.assignment().get(node.parentId());
            if (target == null) continue;
            result.append("            - id: route-").append(++number).append("\n")
                    .append("              uri: http://").append(target).append(":8080\n")
                    .append("              predicates:\n                - ").append(json.writeValueAsString("Path=" + node.httpPath())).append("\n");
            if (node.httpMethod() != null && !node.httpMethod().equals("ANY"))
                result.append("                - ").append(json.writeValueAsString("Method=" + node.httpMethod())).append("\n");
        }
        return result.toString();
    }
    private String compose(ProposalEngine.Scenario scenario) {
        StringBuilder text = new StringBuilder("services:\n  api-gateway:\n    build: ./api-gateway\n    ports:\n      - \"8080:8080\"\n");
        for (var service : scenario.services()) {
            text.append("  ").append(service.id()).append(":\n    build: ./").append(service.id())
                    .append("\n    environment:\n      SPRING_DATASOURCE_URL: jdbc:postgresql://")
                    .append(service.id()).append("-db:5432/service\n      SPRING_DATASOURCE_USERNAME: service\n")
                    .append("      SPRING_DATASOURCE_PASSWORD: service-local\n    depends_on:\n      - ")
                    .append(service.id()).append("-db\n")
                    .append("  ").append(service.id()).append("-db:\n    image: postgres:17-alpine\n")
                    .append("    environment:\n      POSTGRES_DB: service\n      POSTGRES_USER: service\n")
                    .append("      POSTGRES_PASSWORD: service-local\n");
        }
        return text.toString();
    }
    @PreDestroy void shutdown() { executor.close(); }
}
