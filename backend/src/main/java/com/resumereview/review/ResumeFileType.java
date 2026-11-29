package com.resumereview.review;

import java.util.Locale;

/**
 * Detects the resume format from both the file name and the file's first bytes,
 * so a renamed file of another type is rejected.
 */
public enum ResumeFileType {
    PDF,
    DOCX;

    public static ResumeFileType detect(String filename, byte[] content) {
        if (filename == null || content == null || content.length < 4) {
            return null;
        }
        String name = filename.toLowerCase(Locale.ROOT);
        if (name.endsWith(".pdf") && startsWith(content, "%PDF")) {
            return PDF;
        }
        // DOCX files are ZIP archives, which start with "PK".
        if (name.endsWith(".docx") && content[0] == 'P' && content[1] == 'K') {
            return DOCX;
        }
        return null;
    }

    private static boolean startsWith(byte[] content, String prefix) {
        for (int i = 0; i < prefix.length(); i++) {
            if (content[i] != prefix.charAt(i)) {
                return false;
            }
        }
        return true;
    }
}
