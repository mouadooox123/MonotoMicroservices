package fr.neonsplit.demo.billing;

import fr.neonsplit.demo.orders.CustomerOrder;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.Id;
import jakarta.persistence.OneToOne;
import jakarta.persistence.Table;
import java.math.BigDecimal;

@Entity
@Table(name = "invoices")
public class Invoice {
    @Id
    @GeneratedValue
    private Long id;
    @OneToOne(optional = false)
    private CustomerOrder order;
    private BigDecimal amount;

    protected Invoice() {}

    public Invoice(CustomerOrder order) {
        this.order = order;
        this.amount = order.getTotal();
    }
}
