package fr.neonsplit.ingestion;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

class ArchiveReaderTest {
    @TempDir Path tempDirectory;
    private final ArchiveReader reader = new ArchiveReader();

    @Test
    void selectsProductionSourcesFromSeveralMavenModules() throws IOException {
        Path input = zip(Map.of(
                "shop/pom.xml", "<project/>",
                "shop/orders/pom.xml", "<project/>",
                "shop/orders/src/main/java/Order.java", "class Order {}",
                "shop/billing/src/main/java/Invoice.java", "class Invoice {}",
                "shop/orders/src/test/java/ExampleTest.java", "class ExampleTest {}",
                "shop/target/generated-sources/Stub.java", "class Stub {}"));

        SourceBundle bundle = reader.read(input, UploadKind.ZIP, "shop.zip");

        assertThat(bundle.mavenDescriptors()).containsExactly("shop/orders/pom.xml", "shop/pom.xml");
        assertThat(bundle.files()).extracting(SourceBundle.SourceFile::path)
                .containsExactly("shop/billing/src/main/java/Invoice.java", "shop/orders/src/main/java/Order.java");
    }

    @Test
    void rejectsUnsafeEntryEvenWhenItIsNotJava() throws IOException {
        Path input = zip(Map.of("../settings.xml", "<settings/>", "Safe.java", "class Safe {}"));

        assertThatThrownBy(() -> reader.read(input, UploadKind.ZIP, "project.zip"))
                .isInstanceOf(InvalidUploadException.class)
                .hasMessageContaining("chemin non autorisé");
    }

    @Test
    void boundsTheUncompressedSizeOfNonSourceEntries() throws IOException {
        Path input = tempDirectory.resolve("oversized.zip");
        byte[] block = new byte[1024 * 1024];
        try (var output = new ZipOutputStream(Files.newOutputStream(input))) {
            output.putNextEntry(new ZipEntry("payload.txt"));
            for (int index = 0; index < 33; index++) {
                output.write(block);
            }
            output.closeEntry();
        }

        assertThatThrownBy(() -> reader.read(input, UploadKind.ZIP, "oversized.zip"))
                .isInstanceOf(InvalidUploadException.class)
                .hasMessageContaining("après décompression");
    }

    @Test
    void rejectsNonZipContents() throws IOException {
        Path input = Files.writeString(tempDirectory.resolve("invalid.zip"), "class Wrong {}");

        assertThatThrownBy(() -> reader.read(input, UploadKind.ZIP, "invalid.zip"))
                .isInstanceOf(InvalidUploadException.class)
                .hasMessageContaining("ZIP illisible");
    }

    private Path zip(Map<String, String> entries) throws IOException {
        Path path = tempDirectory.resolve("input.zip");
        try (var output = new ZipOutputStream(Files.newOutputStream(path))) {
            for (var entry : entries.entrySet()) {
                output.putNextEntry(new ZipEntry(entry.getKey()));
                output.write(entry.getValue().getBytes(StandardCharsets.UTF_8));
                output.closeEntry();
            }
        }
        return path;
    }
}
