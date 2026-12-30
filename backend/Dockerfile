FROM public.ecr.aws/docker/library/maven:3.9.15-eclipse-temurin-25 AS build
WORKDIR /app
COPY backend/pom.xml ./
COPY backend/src ./src
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp verify

FROM public.ecr.aws/docker/library/eclipse-temurin:25-jre
WORKDIR /app
COPY --from=build /app/target/neonsplit-0.1.0.jar /app/neonsplit.jar
RUN mkdir -p /queue && chown 10001:10001 /queue
USER 10001:10001
ENTRYPOINT ["java", "-jar", "/app/neonsplit.jar"]
