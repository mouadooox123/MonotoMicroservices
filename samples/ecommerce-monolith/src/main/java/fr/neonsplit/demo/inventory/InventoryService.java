package fr.neonsplit.demo.inventory;

import fr.neonsplit.demo.orders.OrderService;
import org.springframework.context.annotation.Lazy;
import org.springframework.stereotype.Service;

@Service
public class InventoryService {
    private final StockRepository stock;
    private final OrderService orders;

    public InventoryService(StockRepository stock, @Lazy OrderService orders) {
        this.stock = stock;
        this.orders = orders;
    }

    public void reserve(String sku, int units) {
        if (!orders.hasPendingReservation(sku)) {
            throw new IllegalStateException("Aucune commande en attente pour ce produit.");
        }
        StockItem item = stock.findById(sku).orElseThrow();
        item.remove(units);
    }
}
