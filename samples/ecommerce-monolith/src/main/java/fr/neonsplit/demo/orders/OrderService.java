package fr.neonsplit.demo.orders;

import fr.neonsplit.demo.billing.BillingService;
import fr.neonsplit.demo.catalog.Product;
import fr.neonsplit.demo.catalog.ProductRepository;
import fr.neonsplit.demo.inventory.InventoryService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;

@Service
public class OrderService {
    private final OrderRepository orders;
    private final ProductRepository products;
    private final InventoryService inventory;
    private final BillingService billing;

    public OrderService(OrderRepository orders, ProductRepository products, InventoryService inventory,
                        BillingService billing) {
        this.orders = orders;
        this.products = products;
        this.inventory = inventory;
        this.billing = billing;
    }

    @Transactional
    public CustomerOrder place(String sku, int quantity) {
        validateQuantity(quantity);
        Product product = findProduct(sku);
        CustomerOrder order = orders.save(new CustomerOrder(sku, quantity, total(product, quantity)));
        inventory.reserve(product.getSku(), quantity);
        billing.issue(order);
        order.confirm();
        return order;
    }

    public boolean hasPendingReservation(String sku) {
        return orders.existsBySkuAndPendingTrue(sku);
    }

    public CustomerOrder find(Long id) {
        return orders.findById(id).orElseThrow();
    }

    private BigDecimal total(Product product, int quantity) {
        return product.getPrice().multiply(BigDecimal.valueOf(quantity));
    }

    private Product findProduct(String sku) {
        return products.findById(sku).orElseThrow();
    }

    private void validateQuantity(int quantity) {
        if (quantity <= 0) {
            throw new IllegalArgumentException("La quantité doit être positive.");
        }
    }
}
