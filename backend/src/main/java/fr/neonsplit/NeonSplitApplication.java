package fr.neonsplit;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableScheduling;

@EnableScheduling
@SpringBootApplication
public class NeonSplitApplication {
    public static void main(String[] args) {
        SpringApplication.run(NeonSplitApplication.class, args);
    }
}
