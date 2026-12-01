package com.runeditrun.cabin.cleaner;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import org.json.JSONObject;

final class CabinClient {
    static final String TURNOVERS = "/api/cabin/android/turnovers";

    final String origin;
    private String session;

    CabinClient(String address) {
        URI uri = URI.create(address.trim());
        if (uri.getHost() == null || uri.getRawUserInfo() != null || uri.getRawQuery() != null ||
                uri.getRawFragment() != null || !uri.getPath().matches("/?") ||
                (!"https".equals(uri.getScheme()) &&
                 !(BuildConfig.DEBUG && "http".equals(uri.getScheme()) && "127.0.0.1".equals(uri.getHost())))) {
            throw new IllegalArgumentException();
        }
        origin = uri.getScheme() + "://" + uri.getRawAuthority().toLowerCase(Locale.ROOT);
    }

    void emailLink(String email) throws Exception {
        JSONObject result = call("/auth/magic-link", new JSONObject().put("email", email), 202);
        if (result.has("requiredProvider")) {
            throw new Rejected(400, "This account uses an identity provider. Use Cabin in your browser.");
        }
    }

    void confirm(String address) throws Exception {
        URI link;
        try {
            link = URI.create(address.trim());
        } catch (IllegalArgumentException invalid) {
            throw new Rejected(400, "Paste the sign-in link from this Cabin installation.");
        }
        String linkOrigin = link.getScheme() + "://" + link.getRawAuthority();
        String query = link.getRawQuery();
        if (!origin.equalsIgnoreCase(linkOrigin) || !"/auth/confirm".equals(link.getPath()) ||
                query == null || !query.matches("token=[A-Za-z0-9_-]+") || link.getRawFragment() != null) {
            throw new Rejected(400, "Paste the sign-in link from this Cabin installation.");
        }
        try {
            call("/auth/confirm", new JSONObject().put("token", query.substring("token=".length())), 303);
        } catch (Rejected error) {
            if (error.status == 400) throw new Rejected(400, "This link is invalid or expired. Request a fresh sign-in link.");
            throw error;
        }
        if (session == null) throw new IOException();
    }

    void signOut() throws Exception {
        try {
            if (session != null) call("/auth/signout", new JSONObject(), 204);
        } finally {
            session = null;
        }
    }

    JSONObject call(String path, JSONObject body, int expected) throws Exception {
        HttpURLConnection connection = (HttpURLConnection) URI.create(origin + path).toURL().openConnection();
        try {
            connection.setConnectTimeout(12_000);
            connection.setReadTimeout(20_000);
            connection.setInstanceFollowRedirects(false);
            connection.setUseCaches(false);
            connection.setRequestProperty("Accept", "application/json");
            if (session != null) connection.setRequestProperty("Cookie", session);
            if (body != null) {
                byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                connection.setRequestMethod("POST");
                connection.setRequestProperty("Origin", origin);
                connection.setRequestProperty("Content-Type", "application/json");
                connection.setFixedLengthStreamingMode(bytes.length);
                connection.setDoOutput(true);
                try (var output = connection.getOutputStream()) {
                    output.write(bytes);
                }
            }
            int status = connection.getResponseCode();
            if (status != expected) {
                String message = "Cabin could not complete this request (" + status + ").";
                try (var input = connection.getErrorStream()) {
                    if (input != null) message = readJson(input).optString("error", message);
                } catch (Exception ignored) {
                    // Some hosts return an HTML error page.
                }
                throw new Rejected(status, message);
            }
            if (expected == 303) {
                String cookie = connection.getHeaderField("Set-Cookie");
                if (cookie != null) session = cookie.split(";", 2)[0];
                return new JSONObject();
            }
            if (expected == 204) return new JSONObject();
            try (var input = connection.getInputStream()) {
                return readJson(input);
            }
        } finally {
            connection.disconnect();
        }
    }

    private JSONObject readJson(InputStream input) throws Exception {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        byte[] chunk = new byte[8192];
        for (int count; (count = input.read(chunk)) != -1;) {
            if (bytes.size() + count > 4_000_000) throw new IOException();
            bytes.write(chunk, 0, count);
        }
        return new JSONObject(new String(bytes.toByteArray(), StandardCharsets.UTF_8));
    }

    static final class Rejected extends IOException {
        final int status;

        Rejected(int status, String message) {
            super(message);
            this.status = status;
        }
    }
}
