package fr.neonsplit.demo.catalog;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;

@Entity
@Table(name = "products")
public class Product {
    @Id
    private String sku;
    private String label;
    private BigDecimal price;

    protected Product() {}

    public Product(String sku, String label, BigDecimal price) {
        this.sku = sku;
        this.label = label;
        this.price = price;
    }

    public String getSku() { return sku; }
    public String getLabel() { return label; }
    public BigDecimal getPrice() { return price; }
}
