package fr.neonsplit.api;

import fr.neonsplit.ingestion.InvalidUploadException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.server.ResponseStatusException;

@RestControllerAdvice
public class ApiErrors {
    public record ErrorMessage(String message) {}

    @ExceptionHandler(InvalidUploadException.class)
    ResponseEntity<ErrorMessage> invalid(InvalidUploadException error) {
        return ResponseEntity.badRequest().body(new ErrorMessage(error.getMessage()));
    }

    @ExceptionHandler(MaxUploadSizeExceededException.class)
    ResponseEntity<ErrorMessage> tooLarge() {
        return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
                .body(new ErrorMessage("La taille maximale d’un dépôt est de 16 Mio."));
    }

    @ExceptionHandler({MissingServletRequestPartException.class, MissingServletRequestParameterException.class})
    ResponseEntity<ErrorMessage> missingFile() {
        return ResponseEntity.badRequest().body(new ErrorMessage("Sélectionnez un fichier à analyser."));
    }

    @ExceptionHandler(ResponseStatusException.class)
    ResponseEntity<ErrorMessage> status(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).body(new ErrorMessage(error.getReason()));
    }
}
