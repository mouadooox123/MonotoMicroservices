package demo.pricing;

import java.math.BigDecimal;

public final class Pricing {
    public BigDecimal total(BigDecimal unitPrice, int quantity) {
        return applyDiscount(unitPrice.multiply(BigDecimal.valueOf(quantity)), quantity);
    }

    private BigDecimal applyDiscount(BigDecimal subtotal, int quantity) {
        if (quantity >= 10) {
            return subtotal.multiply(new BigDecimal("0.90"));
        }
        return subtotal;
    }
}
