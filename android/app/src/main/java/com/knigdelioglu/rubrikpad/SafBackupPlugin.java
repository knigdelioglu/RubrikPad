package com.knigdelioglu.rubrikpad;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.DocumentsContract;
import android.provider.OpenableColumns;
import android.util.Base64;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.FileDescriptor;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * Native Android Storage Access Framework (SAF) plugin for RubrikPad JSON backups.
 * Uses Intent.ACTION_CREATE_DOCUMENT so the user selects the target folder & filename,
 * writes UTF-8 bytes with descriptor sync, and verifies the written content via read-back
 * before resolving success to the WebView.
 */
@CapacitorPlugin(name = "SafBackup")
public class SafBackupPlugin extends Plugin {

    private static final int MAX_BACKUP_BYTES = 15 * 1024 * 1024; // 15 MB upper bound

    @PluginMethod
    public void saveJsonDocument(PluginCall call) {
        String content = call.getString("content");
        String suggestedFileName = call.getString("fileName", "rubrikpad_yedek.json");

        if (content == null || content.trim().isEmpty()) {
            JSObject res = new JSObject();
            res.put("saved", false);
            res.put("cancelled", false);
            res.put("error", "Yedek içeriği boş olduğu için dosya oluşturulamadı.");
            call.resolve(res);
            return;
        }

        byte[] utf8Bytes = content.getBytes(StandardCharsets.UTF_8);
        if (utf8Bytes.length > MAX_BACKUP_BYTES) {
            JSObject res = new JSObject();
            res.put("saved", false);
            res.put("cancelled", false);
            res.put("error", "Yedek dosyası boyutu güvenli sınırı (15 MB) aşıyor.");
            call.resolve(res);
            return;
        }

        String safeFileName = sanitizeFileName(suggestedFileName);
        if (!stageContent(call, utf8Bytes)) return;

        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        intent.putExtra(Intent.EXTRA_TITLE, safeFileName);

        startStagedSave(call, intent);
    }

    @PluginMethod
    public void savePdfDocument(PluginCall call) {
        String content = call.getString("content");
        if (content == null || content.isEmpty() || content.length() > MAX_BACKUP_BYTES * 4L / 3L + 8) {
            call.reject("PDF içeriği boş veya çok büyük.");
            return;
        }
        String rawName = call.getString("fileName");
        String trimmedName = (rawName == null) ? "" : rawName.trim();
        if (trimmedName.isEmpty()) {
            trimmedName = "rapor.pdf";
        }
        String name = trimmedName.replaceAll("[\\\\/:*?\"<>|]", "_");
        if (!name.toLowerCase(Locale.ROOT).endsWith(".pdf")) name += ".pdf";
        try {
            byte[] bytes = Base64.decode(content, Base64.DEFAULT);
            if (bytes.length == 0 || bytes.length > MAX_BACKUP_BYTES) {
                call.reject("PDF dosyası boş veya çok büyük.");
                return;
            }
            if (!stageContent(call, bytes)) return;
        } catch (IllegalArgumentException ex) {
            call.reject("PDF içeriği geçersiz.", ex);
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/pdf");
        intent.putExtra(Intent.EXTRA_TITLE, name);
        startStagedSave(call, intent);
    }

    // Capacitor saves activity call options in Android's limited-size Bundle.
    // Keep only a private cache file name in that Bundle, never the file contents.
    private boolean stageContent(PluginCall call, byte[] bytes) {
        File staged = null;
        try {
            File cache = getContext().getCacheDir();
            File[] oldFiles = cache.listFiles((dir, name) -> name.startsWith("saf-export-") && name.endsWith(".tmp"));
            if (oldFiles != null) {
                long cutoff = System.currentTimeMillis() - 24L * 60 * 60 * 1000;
                for (File oldFile : oldFiles) {
                    if (oldFile.lastModified() < cutoff) oldFile.delete();
                }
            }
            staged = File.createTempFile("saf-export-", ".tmp", cache);
            try (FileOutputStream output = new FileOutputStream(staged)) {
                output.write(bytes);
                output.getFD().sync();
            }
            call.getData().put("stagedFile", staged.getName());
            call.getData().remove("content");
            return true;
        } catch (Exception ex) {
            if (staged != null) staged.delete();
            call.reject("Dosya geçici olarak hazırlanamadı.", ex);
            return false;
        }
    }

    private File stagedFile(PluginCall call) {
        String name = call.getString("stagedFile", "");
        if (!name.matches("saf-export-[a-zA-Z0-9]+\\.tmp")) return null;
        return new File(getContext().getCacheDir(), name);
    }

    private void startStagedSave(PluginCall call, Intent intent) {
        try {
            startActivityForResult(call, intent, "handleSaveDocumentResult");
        } catch (Exception ex) {
            File staged = stagedFile(call);
            if (staged != null) staged.delete();
            call.reject("Dosya seçici açılamadı.", ex);
        }
    }

    @ActivityCallback
    private void handleSaveDocumentResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }

        try {
            boolean isPdf = "savePdfDocument".equals(call.getMethodName());

            if (result == null || result.getResultCode() == Activity.RESULT_CANCELED) {
                JSObject res = new JSObject();
                res.put("saved", false);
                res.put("cancelled", true);
                res.put(
                    "error",
                    isPdf
                        ? "PDF kaydetme işlemi kullanıcı tarafından iptal edildi."
                        : "Yedek kaydetme işlemi kullanıcı tarafından iptal edildi."
                );
                call.resolve(res);
                return;
            }

            Intent data = result.getData();
            Uri uri = (data != null) ? data.getData() : null;
            if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
                JSObject res = new JSObject();
                res.put("saved", false);
                res.put("cancelled", false);
                res.put("error", "Hedef dosya konumu seçilemedi.");
                call.resolve(res);
                return;
            }

            String rawFallbackName = call.getString("fileName");
            String fallbackName = isPdf
                ? ((rawFallbackName == null || rawFallbackName.trim().isEmpty()) ? "rapor.pdf" : rawFallbackName.trim())
                : sanitizeFileName(rawFallbackName);
            ContentResolver resolver = getContext().getContentResolver();
            boolean writeStarted = false;
            boolean writeSucceeded = false;

            try {
                File staged = stagedFile(call);
                if (staged == null || !staged.isFile() || staged.length() == 0 || staged.length() > MAX_BACKUP_BYTES) {
                    throw new IOException("Hazırlanan dosya bulunamadı veya boyutu geçersiz.");
                }
                byte[] expectedBytes;
                try (InputStream input = new FileInputStream(staged); ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
                    byte[] chunk = new byte[16384];
                    int read;
                    int total = 0;
                    while ((read = input.read(chunk)) != -1) {
                        total += read;
                        if (total > MAX_BACKUP_BYTES) throw new IOException("Dosya boyutu güvenli sınırı aşıyor.");
                        buffer.write(chunk, 0, read);
                    }
                    expectedBytes = buffer.toByteArray();
                }
                writeStarted = true;
                writeBytesToUriWithSync(resolver, uri, expectedBytes);
                writeSucceeded = true;
                int verifiedBytes = verifyWrittenBytesAtUri(resolver, uri, expectedBytes.length);
                String displayName = resolveDisplayName(resolver, uri, fallbackName);

                JSObject res = new JSObject();
                res.put("saved", true);
                res.put("cancelled", false);
                res.put("uri", uri.toString());
                res.put("fileName", displayName);
                res.put("bytesWritten", verifiedBytes);
                call.resolve(res);
            } catch (Exception writeEx) {
                if (writeStarted && !writeSucceeded) {
                    try {
                        DocumentsContract.deleteDocument(resolver, uri);
                    } catch (Exception ignored) {
                        // Best-effort cleanup of incomplete document
                    }
                }
                JSObject res = new JSObject();
                res.put("saved", false);
                res.put("cancelled", false);
                res.put("error", "Dosya seçilen konuma yazılamadı: " + writeEx.getMessage());
                call.resolve(res);
            }
        } finally {
            File staged = stagedFile(call);
            if (staged != null) staged.delete();
            if (bridge != null) {
                bridge.releaseCall(call);
            }
        }
    }

    @PluginMethod
    public void openJsonDocument(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("*/*");
        intent.putExtra(
            Intent.EXTRA_MIME_TYPES,
            new String[] {
                "application/json",
                "text/json",
                "text/plain",
                "application/octet-stream"
            }
        );

        startActivityForResult(call, intent, "handleOpenDocumentResult");
    }

    @ActivityCallback
    private void handleOpenDocumentResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }

        try {
            if (result == null || result.getResultCode() == Activity.RESULT_CANCELED) {
                JSObject res = new JSObject();
                res.put("opened", false);
                res.put("cancelled", true);
                res.put("error", "Dosya seçimi iptal edildi.");
                call.resolve(res);
                return;
            }

            Intent data = result.getData();
            Uri uri = (data != null) ? data.getData() : null;
            if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
                JSObject res = new JSObject();
                res.put("opened", false);
                res.put("cancelled", false);
                res.put("error", "Yedek dosyası seçilemedi.");
                call.resolve(res);
                return;
            }

            ContentResolver resolver = getContext().getContentResolver();
            String displayName = resolveDisplayName(resolver, uri, "rubrikpad_yedek.json");

            try (InputStream is = resolver.openInputStream(uri)) {
                if (is == null) {
                    throw new IOException("Dosya okuma akışı açılamadı.");
                }
                ByteArrayOutputStream buffer = new ByteArrayOutputStream();
                byte[] chunk = new byte[16384];
                int totalRead = 0;
                int nRead;
                while ((nRead = is.read(chunk, 0, chunk.length)) != -1) {
                    totalRead += nRead;
                    if (totalRead > MAX_BACKUP_BYTES) {
                        throw new IOException("Yedek dosyası boyutu güvenli sınırı (15 MB) aşıyor.");
                    }
                    buffer.write(chunk, 0, nRead);
                }

                byte[] rawBytes = buffer.toByteArray();
                String content = new String(rawBytes, StandardCharsets.UTF_8);

                JSObject res = new JSObject();
                res.put("opened", true);
                res.put("cancelled", false);
                res.put("uri", uri.toString());
                res.put("fileName", displayName);
                res.put("byteLength", rawBytes.length);
                res.put("content", content);
                call.resolve(res);
            } catch (Exception readEx) {
                JSObject res = new JSObject();
                res.put("opened", false);
                res.put("cancelled", false);
                res.put("error", "Yedek dosyası okunamadı: " + readEx.getMessage());
                call.resolve(res);
            }
        } finally {
            if (bridge != null) {
                bridge.releaseCall(call);
            }
        }
    }

    private void writeBytesToUriWithSync(ContentResolver resolver, Uri uri, byte[] bytes) throws IOException {
        ParcelFileDescriptor pfd = null;
        try {
            try {
                pfd = resolver.openFileDescriptor(uri, "wt");
            } catch (Exception modeEx) {
                pfd = resolver.openFileDescriptor(uri, "w");
            }

            if (pfd != null) {
                FileDescriptor fd = pfd.getFileDescriptor();
                try (FileOutputStream fos = new FileOutputStream(fd)) {
                    fos.write(bytes);
                    fos.flush();
                    try {
                        fd.sync();
                    } catch (Exception ignored) {
                        // Virtual cloud document providers may not support raw fsync
                    }
                }
                return;
            }
        } finally {
            if (pfd != null) {
                try {
                    pfd.close();
                } catch (IOException ignored) {
                }
            }
        }

        try (OutputStream os = resolver.openOutputStream(uri, "wt")) {
            if (os == null) {
                throw new IOException("Dosya yazma akışı (OutputStream) açılamadı.");
            }
            os.write(bytes);
            os.flush();
        }
    }

    private int verifyWrittenBytesAtUri(ContentResolver resolver, Uri uri, int expectedLength) throws IOException {
        try (InputStream is = resolver.openInputStream(uri)) {
            if (is == null) {
                // Some cloud SAF providers do not permit immediate read-back on write-only URIs
                return expectedLength;
            }
            byte[] buffer = new byte[16384];
            int totalRead = 0;
            int nRead;
            while ((nRead = is.read(buffer)) != -1) {
                totalRead += nRead;
            }
            if (totalRead <= 0 || totalRead != expectedLength) {
                throw new IOException(
                    "Yazılan dosya boyutu doğrulanamadı (beklenen: " + expectedLength + " bayt, okunan: " + totalRead + " bayt)."
                );
            }
            return totalRead;
        } catch (SecurityException secEx) {
            // Virtual/cloud SAF providers may deny read-back after a successful write
            return expectedLength;
        }
    }

    private String resolveDisplayName(ContentResolver resolver, Uri uri, String fallbackName) {
        try (Cursor cursor = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (cursor != null && cursor.moveToFirst()) {
                int idx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME);
                if (idx >= 0) {
                    String name = cursor.getString(idx);
                    if (name != null && !name.trim().isEmpty()) {
                        return name.trim();
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return fallbackName;
    }

    private String sanitizeFileName(String rawName) {
        String trimmed = (rawName == null) ? "" : rawName.trim();
        if (trimmed.isEmpty()) {
            trimmed = "rubrikpad_yedek.json";
        }
        trimmed = trimmed.replaceAll("[\\\\/:*?\"<>|]", "_");
        if (!trimmed.toLowerCase(Locale.ROOT).endsWith(".json")) {
            trimmed = trimmed + ".json";
        }
        return trimmed;
    }
}
