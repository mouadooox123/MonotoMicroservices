package fr.neonsplit.demo.orders;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/orders")
public class OrderController {
    private final OrderService orders;

    public OrderController(OrderService orders) {
        this.orders = orders;
    }

    public record NewOrder(String sku, int quantity) {}

    @PostMapping
    public CustomerOrder place(@RequestBody NewOrder request) {
        return orders.place(request.sku(), request.quantity());
    }

    @GetMapping("/{id}")
    public CustomerOrder find(@PathVariable Long id) {
        return orders.find(id);
    }
}
