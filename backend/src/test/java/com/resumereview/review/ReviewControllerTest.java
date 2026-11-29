package com.resumereview.review;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.TestPropertySource;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(ReviewController.class)
@TestPropertySource(properties = "app.cors.allowed-origins=http://localhost:5173")
class ReviewControllerTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void acceptsPdf() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "resume.pdf", "application/pdf",
                "%PDF-1.7 test".getBytes(StandardCharsets.US_ASCII));

        mockMvc.perform(multipart("/api/reviews").file(file))
                .andExpect(status().isAccepted())
                .andExpect(jsonPath("$.status").value("queued"));
    }

    @Test
    void rejectsRenamedTextFile() throws Exception {
        MockMultipartFile file = new MockMultipartFile(
                "file", "resume.pdf", "application/pdf",
                "just some text".getBytes(StandardCharsets.US_ASCII));

        mockMvc.perform(multipart("/api/reviews").file(file))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.message").value("Please upload a PDF or DOCX file."));
    }
}
