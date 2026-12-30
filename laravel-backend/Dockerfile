FROM public.ecr.aws/docker/library/maven:3.9.15-eclipse-temurin-25 AS engine
WORKDIR /build
COPY analysis-engine/pom.xml .
COPY analysis-engine/src ./src
RUN --mount=type=cache,target=/root/.m2 mvn -B -ntp verify

FROM public.ecr.aws/docker/library/eclipse-temurin:25-jre AS java
FROM public.ecr.aws/docker/library/php:8.2-cli-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends libpq-dev libzip-dev libonig-dev unzip \
    && docker-php-ext-install -j2 pdo_pgsql mbstring zip pcntl \
    && rm -rf /var/lib/apt/lists/*
COPY --from=java /opt/java/openjdk /opt/java/openjdk
ENV JAVA_HOME=/opt/java/openjdk
ENV PATH="/opt/java/openjdk/bin:${PATH}"
COPY --from=public.ecr.aws/docker/library/composer:2 /usr/bin/composer /usr/bin/composer
WORKDIR /app
COPY laravel-backend/composer.json laravel-backend/composer.lock ./
COPY laravel-backend/ ./
RUN --mount=type=cache,target=/root/.composer/cache mkdir -p storage/app/private storage/framework/cache/data storage/framework/sessions storage/framework/views storage/logs \
    && composer install --no-dev --no-interaction --prefer-dist --no-progress --optimize-autoloader \
    && chown -R www-data:www-data storage bootstrap/cache
COPY --from=engine /build/target/analysis-engine.jar /opt/neonsplit/analysis-engine.jar
ENV NEONSPLIT_ENGINE_JAR=/opt/neonsplit/analysis-engine.jar
USER www-data
EXPOSE 8000
CMD ["php", "-d", "memory_limit=512M", "-S", "0.0.0.0:8000", "-t", "public", "public/index.php"]
