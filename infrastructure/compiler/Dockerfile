FROM public.ecr.aws/docker/library/maven:3.9.15-eclipse-temurin-25 AS build
WORKDIR /build
COPY samples/ecommerce-monolith/pom.xml pom.xml
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp dependency:copy-dependencies -DoutputDirectory=/libs
COPY infrastructure/compiler/CompilerWorker.java .
RUN javac CompilerWorker.java

FROM public.ecr.aws/docker/library/eclipse-temurin:25-jdk
WORKDIR /opt/check
COPY --from=build /libs/ /opt/check/libs/
COPY --from=build /build/CompilerWorker.class .
RUN mkdir -p /queue && chown 10001:10001 /queue
USER 10001:10001
ENTRYPOINT ["java", "-Xmx80m", "CompilerWorker"]
