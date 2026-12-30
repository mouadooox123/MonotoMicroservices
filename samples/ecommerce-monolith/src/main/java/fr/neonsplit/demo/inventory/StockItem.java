package fr.neonsplit.demo.inventory;

import fr.neonsplit.demo.catalog.Product;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;

@Entity
@Table(name = "stock_items")
public class StockItem {
    @Id
    private String sku;
    @ManyToOne(optional = false)
    private Product product;
    private int available;

    protected StockItem() {}

    public StockItem(Product product, int available) {
        this.product = product;
        this.sku = product.getSku();
        this.available = available;
    }

    public void remove(int units) {
        if (units > available) {
            throw new IllegalStateException("Stock insuffisant.");
        }
        available -= units;
    }
}
