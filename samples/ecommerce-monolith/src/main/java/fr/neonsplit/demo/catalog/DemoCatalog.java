package fr.neonsplit.demo.catalog;

import fr.neonsplit.demo.inventory.StockItem;
import fr.neonsplit.demo.inventory.StockRepository;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import java.math.BigDecimal;

@Configuration
public class DemoCatalog {
    @Bean
    ApplicationRunner populate(ProductRepository products, StockRepository stock) {
        return args -> {
            Product product = products.save(new Product("BAG-01", "Sac de courses", new BigDecimal("12.50")));
            stock.save(new StockItem(product, 80));
        };
    }
}
