package fr.neonsplit.demo.billing;

import fr.neonsplit.demo.orders.CustomerOrder;
import org.springframework.stereotype.Service;

@Service
public class BillingService {
    private final InvoiceRepository invoices;

    public BillingService(InvoiceRepository invoices) {
        this.invoices = invoices;
    }

    public Invoice issue(CustomerOrder order) {
        return invoices.save(new Invoice(order));
    }
}
