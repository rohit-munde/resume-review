package com.resumereview.review;

import java.io.IOException;
import java.util.Map;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/**
 * Accepts a resume upload and queues a review.
 *
 * The review pipeline itself (parse, extract, assess, score, coach, guard, render)
 * is not implemented yet; see docs/architecture.md for the design.
 */
@RestController
@RequestMapping("/api/reviews")
public class ReviewController {

    static final long MAX_BYTES = 5L * 1024 * 1024;
    private static final int MAX_JOB_DESCRIPTION_CHARS = 20_000;

    @PostMapping(consumes = "multipart/form-data")
    public ResponseEntity<Map<String, String>> create(
            @RequestParam("file") MultipartFile file,
            @RequestParam(value = "targetRole", required = false) String targetRole,
            @RequestParam(value = "jobDescription", required = false) String jobDescription)
            throws IOException {

        if (file.isEmpty()) {
            return badRequest("Choose a resume to review.");
        }
        if (file.getSize() > MAX_BYTES) {
            return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE)
                    .body(Map.of("message", "The file is larger than 5 MB."));
        }
        if (ResumeFileType.detect(file.getOriginalFilename(), file.getBytes()) == null) {
            return badRequest("Please upload a PDF or DOCX file.");
        }
        if (jobDescription != null && jobDescription.length() > MAX_JOB_DESCRIPTION_CHARS) {
            return badRequest("The job description is too long.");
        }

        // TODO: store the file, create a review job and start the pipeline.
        String id = UUID.randomUUID().toString();
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(Map.of("id", id, "status", "queued"));
    }

    private static ResponseEntity<Map<String, String>> badRequest(String message) {
        return ResponseEntity.badRequest().body(Map.of("message", message));
    }
}
