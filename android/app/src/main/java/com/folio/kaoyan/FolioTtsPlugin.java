package com.folio.kaoyan;

import android.media.AudioAttributes;
import android.speech.tts.TextToSpeech;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;

/**
 * Wraps Android's native TextToSpeech engine. Android WebView does not
 * implement the Web Speech API, so the web layer calls this bridge instead.
 */
@CapacitorPlugin(name = "FolioTts")
public class FolioTtsPlugin extends Plugin implements TextToSpeech.OnInitListener {

    private TextToSpeech tts;
    private boolean ready = false;
    private boolean failed = false;
    private String initError;
    private PluginCall pendingCall;
    private String pendingText;
    private String pendingLang = "en-US";
    private float pendingRate = 0.94f;

    @Override
    public void load() {
        getBridge().executeOnMainThread(() -> {
            try {
                tts = new TextToSpeech(getActivity(), this);
            } catch (Exception error) {
                failed = true;
                initError = error.getMessage();
            }
        });
    }

    @Override
    public void onInit(int status) {
        if (status != TextToSpeech.SUCCESS || tts == null) {
            failed = true;
            initError = "系统语音引擎初始化失败";
            if (pendingCall != null) {
                pendingCall.reject(initError);
                pendingCall = null;
            }
            return;
        }

        ready = true;
        AudioAttributes attributes = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_MEDIA)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build();
        tts.setAudioAttributes(attributes);

        if (pendingCall != null) {
            PluginCall call = pendingCall;
            String text = pendingText;
            String lang = pendingLang;
            float rate = pendingRate;
            pendingCall = null;
            pendingText = null;
            speakNow(call, text, lang, rate);
        }
    }

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text", "");
        if (text == null || text.trim().isEmpty()) {
            call.reject("没有可朗读的文本");
            return;
        }

        String lang = call.getString("lang", "en-US");
        Float rateValue = call.getFloat("rate", 0.94f);
        float rate = rateValue == null ? 0.94f : Math.max(0.6f, Math.min(1.4f, rateValue));

        if (failed) {
            call.reject(initError == null ? "系统语音引擎不可用" : initError);
            return;
        }

        if (!ready) {
            // Keep the latest call alive until TextToSpeech finishes initializing.
            // A rapid double tap simply replaces the queued utterance.
            if (pendingCall != null) {
                pendingCall.resolve();
            }
            pendingCall = call;
            pendingText = text;
            pendingLang = lang;
            pendingRate = rate;
            call.setKeepAlive(true);
            return;
        }

        speakNow(call, text, lang, rate);
    }

    private void speakNow(PluginCall call, String text, String lang, float rate) {
        try {
            Locale locale = "en-GB".equalsIgnoreCase(lang) ? Locale.UK : Locale.US;
            if (tts.isLanguageAvailable(locale) < TextToSpeech.LANG_AVAILABLE) {
                if (tts.isLanguageAvailable(Locale.ENGLISH) >= TextToSpeech.LANG_AVAILABLE) {
                    locale = Locale.ENGLISH;
                } else {
                    call.reject("手机缺少英文语音包，请在系统设置中安装 TTS 英文语音");
                    return;
                }
            }

            tts.setLanguage(locale);
            tts.setSpeechRate(rate);
            tts.setPitch(1.0f);
            tts.stop();

            int result = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "folio-" + System.nanoTime());
            if (result == TextToSpeech.SUCCESS) {
                call.resolve();
            } else {
                call.reject("语音播放失败，请检查系统 TTS 引擎");
            }
        } catch (Exception error) {
            call.reject(error.getMessage() == null ? "语音播放失败" : error.getMessage());
        }
    }

    @PluginMethod
    public void stop(PluginCall call) {
        if (tts != null) {
            tts.stop();
        }
        call.resolve();
    }

    @Override
    protected void handleOnDestroy() {
        if (tts != null) {
            tts.stop();
            tts.shutdown();
            tts = null;
        }
        if (pendingCall != null) {
            pendingCall.reject("语音引擎已关闭");
            pendingCall = null;
        }
        super.handleOnDestroy();
    }
}
