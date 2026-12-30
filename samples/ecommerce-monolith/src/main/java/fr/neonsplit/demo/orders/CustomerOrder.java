package fr.neonsplit.demo.orders;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;

@Entity
@Table(name = "customer_orders")
public class CustomerOrder {
    @Id
    @GeneratedValue
    private Long id;
    private String sku;
    private int quantity;
    private BigDecimal total;
    private boolean pending;

    protected CustomerOrder() {}

    public CustomerOrder(String sku, int quantity, BigDecimal total) {
        this.sku = sku;
        this.quantity = quantity;
        this.total = total;
        this.pending = true;
    }

    public Long getId() { return id; }
    public String getSku() { return sku; }
    public int getQuantity() { return quantity; }
    public BigDecimal getTotal() { return total; }
    public boolean isPending() { return pending; }
    public void confirm() { pending = false; }
}
