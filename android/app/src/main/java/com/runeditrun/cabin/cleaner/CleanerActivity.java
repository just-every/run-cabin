package com.runeditrun.cabin.cleaner;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.ImageDecoder;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.text.InputFilter;
import android.text.InputType;
import android.util.Base64;
import android.view.View;
import android.view.inputmethod.InputMethodManager;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONObject;

public final class CleanerActivity extends Activity {
    private static final int PINE = Color.rgb(30, 74, 53);
    private static final int INK = Color.rgb(32, 46, 35);
    private static final int CAMERA = 1;
    private static final int MAX_PHOTOS = 12;
    // Twelve base64 JPEGs and checklist data must fit Cabin's 4 MB request limit.
    private static final int MAX_PHOTO_BYTES = 240_000;
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final List<Button> buttons = new ArrayList<>();
    private final List<CheckBox> checks = new ArrayList<>();
    private final List<byte[]> photos = new ArrayList<>();
    private ScrollView scroll;
    private LinearLayout body;
    private TextView status;
    private EditText caption;
    private TextView photoCount;
    private Button takePhoto;
    private Button removePhoto;
    private CabinClient client;
    private JSONObject selectedJob;
    private JSONArray jobs = new JSONArray();
    private boolean busy;
    private File capture;
    private Uri captureUri;

    @Override
    public void onCreate(Bundle savedState) {
        super.onCreate(savedState);
        getWindow().setFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE,
                android.view.WindowManager.LayoutParams.FLAG_SECURE);
        capture = new File(getCacheDir(), "camera/photo.jpg");
        capture.delete();
        scroll = new ScrollView(this);
        scroll.setBackgroundColor(Color.rgb(250, 247, 238));
        ViewCompat.setOnApplyWindowInsetsListener(scroll, (view, insets) -> {
            Insets edges = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.ime());
            view.setPadding(edges.left, edges.top, edges.right, edges.bottom);
            return insets;
        });
        setContentView(scroll);
        showSignIn("");
    }

    private void screen(String title) {
        buttons.clear();
        scroll.removeAllViews();
        body = new LinearLayout(this);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(20), dp(20), dp(20), dp(24));
        scroll.addView(body);
        text(getString(R.string.app_name), 16).setTextColor(PINE);
        text(title, 29).setAccessibilityHeading(true);
        status = text("", 16);
        status.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        status.setVisibility(View.GONE);
        scroll.scrollTo(0, 0);
    }

    private void message(String value) {
        status.setText(value);
        status.setVisibility(value.isEmpty() ? View.GONE : View.VISIBLE);
    }

    private void showProblem(String value) {
        message(value);
        scroll.smoothScrollTo(0, 0);
    }

    private void showSignIn(String installation) {
        jobs = new JSONArray();
        clearJob();
        screen("Sign in");
        EditText address = field("Cabin installation URL", InputType.TYPE_TEXT_VARIATION_URI, 300);
        address.setText(installation);
        EditText email = field("Work email", InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS, 254);
        button("Email a sign-in link", () -> {
            CabinClient target = installation(address);
            if (target == null) return;
            String recipient = email.getText().toString().trim();
            if (recipient.isEmpty()) {
                message("Enter your work email.");
                return;
            }
            submit(() -> { target.emailLink(recipient); return null; },
                    unused -> message("Check your email. Copy the link and paste it below."));
        });

        text("Paste the link from your invitation or sign-in email.", 16);
        EditText link = field("Email sign-in link", InputType.TYPE_TEXT_VARIATION_PASSWORD, 1200);
        button("Confirm sign-in", () -> {
            CabinClient target = installation(address);
            if (target == null) return;
            String url = link.getText().toString();
            link.setText("");
            submit(() -> {
                target.confirm(url);
                try {
                    return target.call(CabinClient.TURNOVERS, null, 200).getJSONArray("turnovers");
                } catch (Exception error) {
                    try { target.signOut(); } catch (Exception ignored) {}
                    throw error;
                }
            }, found -> {
                client = target;
                jobs = found;
                showJobs("");
            });
        });
    }

    private CabinClient installation(EditText address) {
        try {
            return new CabinClient(address.getText().toString());
        } catch (IllegalArgumentException invalid) {
            message("Enter your Cabin installation’s HTTPS address.");
            return null;
        }
    }

    private void showJobs(String notice) {
        clearJob();
        screen("Your turnovers");
        message(notice);
        button("Refresh turnovers", () -> submit(
                () -> client.call(CabinClient.TURNOVERS, null, 200).getJSONArray("turnovers"),
                found -> { jobs = found; showJobs(""); }));
        button("Sign out", () -> {
            String origin = client.origin;
            submit(() -> { client.signOut(); return null; }, unused -> {
                client = null;
                showSignIn(origin);
                message("Signed out.");
            }, error -> {
                client = null;
                showSignIn(origin);
                message("Signed out on this phone. Cabin could not confirm sign-out with the server.");
            });
        });
        if (jobs.length() == 0) text("No turnovers assigned to you.", 17);
        for (String state : new String[] {"approved", "completed"}) {
            boolean heading = false;
            for (int i = 0; i < jobs.length(); i++) {
                JSONObject job = jobs.optJSONObject(i);
                if (!state.equals(job.optString("status"))) continue;
                if (!heading) {
                    text(state.equals("approved") ? "To do" : "Recently ready", 21).setAccessibilityHeading(true);
                    heading = true;
                }
                button("Open " + job.optString("home"), () -> loadJob(job.optString("id")));
                text(job.optString("window") + " · " + job.optString("timeZone"), 15);
            }
        }
    }

    private void loadJob(String id) {
        submit(() -> client.call(CabinClient.TURNOVERS + "/" + id, null, 200).getJSONObject("turnover"),
                job -> {
                    if (selectedJob != null &&
                            selectedJob.optString("revision").equals(job.optString("revision")) &&
                            selectedJob.optString("bookingRevision").equals(job.optString("bookingRevision")) &&
                            selectedJob.optString("status").equals(job.optString("status")) &&
                            selectedJob.optBoolean("canComplete") == job.optBoolean("canComplete")) {
                        message("Job is up to date.");
                    } else {
                        boolean changed = selectedJob != null;
                        clearJob();
                        selectedJob = job;
                        showJob(job);
                        if (changed) message("The job changed. Review the current checklist.");
                    }
                }, error -> {
                    if (error instanceof CabinClient.Rejected && ((CabinClient.Rejected) error).status == 404) {
                        for (int i = 0; i < jobs.length(); i++) {
                            if (id.equals(jobs.optJSONObject(i).optString("id"))) {
                                jobs.remove(i);
                                break;
                            }
                        }
                        showJobs("This turnover is no longer available to you.");
                    } else {
                        showError(error);
                    }
                });
    }

    private void showJob(JSONObject job) {
        screen(job.optString("home"));
        button("Back to turnovers", () -> showJobs(""));
        text(job.optString("window") + " · " + job.optString("timeZone"), 17);
        String address = job.optString("address");
        if (!address.isEmpty()) text(address, 17);
        if ("completed".equals(job.optString("status"))) {
            text("Marked ready", 20);
            return;
        }
        if (!job.optBoolean("canComplete")) {
            text("You have view-only access to this turnover.", 16);
            return;
        }
        button("Refresh job", () -> loadJob(job.optString("id")));
        text("Checklist", 21).setAccessibilityHeading(true);
        JSONArray items = job.optJSONArray("checklist");
        for (int i = 0; i < items.length(); i++) {
            CheckBox check = new CheckBox(this);
            check.setText(items.optString(i));
            check.setTextSize(17);
            check.setMinHeight(dp(48));
            body.addView(check);
            checks.add(check);
        }
        caption = field("Note for the owner", InputType.TYPE_CLASS_TEXT, 300);
        int required = job.optInt("photosRequired");
        photoCount = text("", 16);
        photoCount.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        takePhoto = button("Take photo", this::takePhoto);
        removePhoto = button("Remove last photo", () -> {
            photos.remove(photos.size() - 1);
            countPhotos();
        });
        countPhotos();
        button("Mark ready", () -> complete(job, required));
    }

    private void complete(JSONObject job, int required) {
        JSONArray checked = new JSONArray();
        for (CheckBox check : checks) {
            if (!check.isChecked()) {
                showProblem("Complete every checklist item.");
                return;
            }
            checked.put(check.getText().toString());
        }
        String note = caption.getText().toString().trim();
        if (note.isEmpty() || photos.size() < required) {
            showProblem("Add a note and at least " + required + (required == 1 ? " photo." : " photos."));
            return;
        }
        submit(() -> {
            JSONArray evidence = new JSONArray();
            for (byte[] photo : photos) {
                evidence.put(new JSONObject().put("photo", Base64.encodeToString(photo, Base64.NO_WRAP))
                        .put("mimeType", "image/jpeg"));
            }
            JSONObject input = new JSONObject().put("id", job.getString("id"))
                    .put("revision", job.getString("revision")).put("bookingRevision", job.getString("bookingRevision"))
                    .put("checks", checked).put("caption", note).put("photos", evidence);
            return client.call("/api/cabin/command",
                    new JSONObject().put("name", "turnover.complete").put("input", input), 200);
        }, result -> {
            try {
                JSONObject saved = result.getJSONObject("result");
                job.put("status", saved.getString("status"));
                job.put("revision", saved.getString("revision"));
                job.put("canComplete", false);
                for (int i = 0; i < jobs.length(); i++) {
                    if (job.optString("id").equals(jobs.optJSONObject(i).optString("id"))) jobs.put(i, job);
                }
            } catch (org.json.JSONException invalid) {
                showError(invalid);
                return;
            }
            showJobs("Marked ready. Your manager can see the completed turnover and photos.");
        }, error -> {
            showError(error);
            if (error instanceof CabinClient.Rejected && ((CabinClient.Rejected) error).status == 404) {
                loadJob(job.optString("id"));
            }
        });
    }

    private void takePhoto() {
        try {
            if (!capture.getParentFile().isDirectory() && !capture.getParentFile().mkdirs()) throw new IOException();
            capture.delete();
            captureUri = FileProvider.getUriForFile(this, getPackageName() + ".camera", capture);
            Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, captureUri);
            camera.setClipData(ClipData.newRawUri("Turnover photo", captureUri));
            camera.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            startActivityForResult(camera, CAMERA);
        } catch (ActivityNotFoundException | IOException unavailable) {
            showProblem("A camera is unavailable on this device.");
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request != CAMERA || captureUri == null) return;
        revokeUriPermission(captureUri, Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        captureUri = null;
        if (result != RESULT_OK || selectedJob == null) {
            capture.delete();
            return;
        }
        submit(() -> {
            try {
                return cameraPhoto(capture);
            } finally {
                capture.delete();
            }
        }, photo -> { photos.add(photo); countPhotos(); },
                error -> showProblem("Could not read the camera photo. Take it again."));
    }

    private static byte[] cameraPhoto(File file) throws IOException {
        Bitmap bitmap = ImageDecoder.decodeBitmap(ImageDecoder.createSource(file), (decoder, info, source) -> {
            int width = info.getSize().getWidth(), height = info.getSize().getHeight();
            int largest = Math.max(width, height);
            if (largest > 1600) decoder.setTargetSize(Math.max(1, width * 1600 / largest),
                    Math.max(1, height * 1600 / largest));
            decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
        });
        try {
            ByteArrayOutputStream output = new ByteArrayOutputStream();
            for (int quality = 88; quality >= 30; quality -= 8) {
                output.reset();
                if (bitmap.compress(Bitmap.CompressFormat.JPEG, quality, output) && output.size() <= MAX_PHOTO_BYTES) {
                    return output.toByteArray();
                }
            }
            throw new IOException();
        } finally {
            bitmap.recycle();
        }
    }

    private void countPhotos() {
        photoCount.setText(getString(R.string.photo_count, photos.size(), selectedJob.optInt("photosRequired")));
        takePhoto.setEnabled(photos.size() < MAX_PHOTOS);
        removePhoto.setEnabled(!photos.isEmpty());
    }

    private void clearJob() {
        selectedJob = null;
        photos.clear();
        checks.clear();
        caption = null;
    }

    private <T> void submit(Callable<T> task, Consumer<T> success) {
        submit(task, success, this::showError);
    }

    private <T> void submit(Callable<T> task, Consumer<T> success, Consumer<Exception> failure) {
        busy = true;
        buttons.forEach(button -> button.setEnabled(false));
        message("Working…");
        worker.execute(() -> {
            try {
                T value = task.call();
                runOnUiThread(() -> finishRequest(() -> { message(""); success.accept(value); }));
            } catch (Exception error) {
                runOnUiThread(() -> finishRequest(() -> failure.accept(error)));
            }
        });
    }

    private void finishRequest(Runnable finish) {
        if (isFinishing() || isDestroyed()) return;
        busy = false;
        buttons.forEach(button -> button.setEnabled(true));
        if (caption != null) countPhotos();
        finish.run();
    }

    private void showError(Exception error) {
        if (error instanceof CabinClient.Rejected) {
            CabinClient.Rejected rejected = (CabinClient.Rejected) error;
            if (client != null && (rejected.status == 401 || rejected.status == 403)) {
                String origin = client.origin;
                client = null;
                showSignIn(origin);
            }
            showProblem(rejected.getMessage());
        } else {
            showProblem("Could not reach Cabin or read its response. Check the connection and try again.");
        }
    }

    private TextView text(String label, int size) {
        TextView view = new TextView(this);
        view.setText(label);
        view.setTextSize(size);
        view.setTextColor(INK);
        view.setPadding(0, dp(7), 0, dp(7));
        body.addView(view);
        return view;
    }

    private EditText field(String label, int type, int max) {
        TextView heading = text(label, 16);
        EditText field = new EditText(this);
        field.setId(View.generateViewId());
        heading.setLabelFor(field.getId());
        field.setHint(label);
        field.setSingleLine(true);
        field.setInputType(InputType.TYPE_CLASS_TEXT | type);
        field.setFilters(new InputFilter[] {new InputFilter.LengthFilter(max)});
        field.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_NO);
        field.setSaveEnabled(false);
        body.addView(field);
        return field;
    }

    private Button button(String label, Runnable action) {
        Button button = new Button(this);
        button.setText(label);
        button.setAllCaps(false);
        button.setMinHeight(dp(48));
        button.setTextColor(Color.WHITE);
        button.setBackgroundTintList(ColorStateList.valueOf(PINE));
        button.setOnClickListener(view -> {
            View focus = getCurrentFocus();
            if (focus != null) getSystemService(InputMethodManager.class).hideSoftInputFromWindow(focus.getWindowToken(), 0);
            action.run();
        });
        body.addView(button);
        buttons.add(button);
        return button;
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    @Override
    public void onBackPressed() {
        if (!busy && selectedJob != null) showJobs("");
        else if (!busy) super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        worker.shutdownNow();
        super.onDestroy();
    }
}
