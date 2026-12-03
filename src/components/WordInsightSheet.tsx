import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpenText,
  GitCompareArrows,
  KeyRound,
  Lightbulb,
  Link2,
  LoaderCircle,
  Quote,
  RefreshCw,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import type { AiSettings, WordInsight } from '../types/ai';
import type { UserPreferences, WordItem } from '../types/vocab';
import { generateWordInsight, describeAiError } from '../utils/aiClient';
import { hasDeepSeekApiKey } from '../utils/aiStorage';
import { speakText } from '../utils/speech';
import { SheetShell } from './SheetShell';

interface WordInsightSheetProps {
  word: WordItem;
  bookName: string;
  preferences: UserPreferences;
  aiSettings: AiSettings;
  onOpenAiSettings: () => void;
  onClose: () => void;
}

const insightCache = new Map<string, WordInsight>();

function cacheKey(word: WordItem, settings: AiSettings): string {
  return `${settings.deepseek.model}|${word.id}|${word.word}`;
}

function SectionTitle({
  icon,
  children,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <h3 className="flex items-center gap-1.5 text-[12px] font-semibold text-[#2A312E] dark:text-[#CFD7D3]">
      <span className="text-[#124938] dark:text-[#6EC49F]">{icon}</span>
      <span>{children}</span>
    </h3>
  );
}

function LoadingBody({ word }: { word: string }): React.ReactElement {
  return (
    <div className="px-5 py-6 space-y-5" aria-live="polite">
      <div className="flex items-center gap-2.5 text-[12.5px] text-[#124938] dark:text-[#6EC49F]">
        <LoaderCircle className="w-4 h-4 animate-spin" />
        <span>DeepSeek 正在拆解「{word}」的词源与考点…</span>
      </div>
      <div className="space-y-3 animate-pulse">
        <div className="h-3 rounded-full bg-black/[0.06] dark:bg-white/[0.07] w-4/5" />
        <div className="h-3 rounded-full bg-black/[0.06] dark:bg-white/[0.07] w-full" />
        <div className="h-3 rounded-full bg-black/[0.06] dark:bg-white/[0.07] w-2/3" />
        <div className="h-24 rounded-2xl bg-black/[0.04] dark:bg-white/[0.05]" />
        <div className="h-3 rounded-full bg-black/[0.06] dark:bg-white/[0.07] w-3/4" />
        <div className="h-3 rounded-full bg-black/[0.06] dark:bg-white/[0.07] w-1/2" />
      </div>
    </div>
  );
}

export const WordInsightSheet: React.FC<WordInsightSheetProps> = ({
  word,
  bookName,
  preferences,
  aiSettings,
  onOpenAiSettings,
  onClose,
}) => {
  const configured = hasDeepSeekApiKey(aiSettings);
  const currentKey = cacheKey(word, aiSettings);
  const [result, setResult] = useState<WordInsight | null>(
    () => insightCache.get(currentKey) ?? null,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  const load = (force = false) => {
    if (!configured) return;
    const key = cacheKey(word, aiSettings);
    if (!force) {
      const cached = insightCache.get(key);
      if (cached) {
        setResult(cached);
        setError(null);
        return;
      }
    } else {
      insightCache.delete(key);
    }

    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    setError(null);
    setResult(null);

    void generateWordInsight(
      {
        settings: aiSettings,
        word: { id: word.id, word: word.word, meaning: word.meaning },
        bookName,
      },
      { signal: controller.signal },
    )
      .then((next) => {
        if (controller.signal.aborted) return;
        insightCache.set(key, next);
        setResult(next);
      })
      .catch((err) => {
        if (controller.signal.aborted) return;
        setError(describeAiError(err));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
  };

  useEffect(() => {
    const key = cacheKey(word, aiSettings);
    const cached = insightCache.get(key);
    if (cached) {
      setResult(cached);
      setError(null);
      setLoading(false);
      return;
    }
    setResult(null);
    setError(null);
    if (configured) {
      load();
    } else {
      setLoading(false);
    }
    return () => {
      requestRef.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [word.id, word.word, aiSettings.deepseek.apiKey, aiSettings.deepseek.model, configured]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <SheetShell
      label={`AI 精讲 ${word.word}`}
      onClose={onClose}
      panelClassName="max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-2xl overflow-hidden pb-safe"
      handleClassName="sm:hidden"
    >
        <div className="px-5 pb-3.5 border-b border-black/[0.055] dark:border-white/[0.065] shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-[#EAF4EF] dark:bg-[#1B3128] text-[#124938] dark:text-[#6EC49F] flex items-center justify-center shrink-0">
                <BookOpenText className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-[16px] font-semibold text-[#14171A] dark:text-[#EEF1F0] truncate">
                    AI 考研精讲
                  </h2>
                  {result && (
                    <span className="shrink-0 text-[9.5px] font-semibold px-1.5 py-0.5 rounded-full bg-[#EAF4EF] dark:bg-[#1B3128] text-[#124938] dark:text-[#6EC49F]">
                      {result.providerLabel}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11.5px] text-[#646E69] dark:text-[#8A9490] truncate">
                  <span className="font-semibold text-[#161918] dark:text-[#EAECEB] text-[13px] mr-1.5">
                    {word.word}
                  </span>
                  <span className="font-num">{bookName} · {word.meaning}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭 AI 精讲"
              className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-xl text-[#6F7673] dark:text-[#949E99] hover:bg-black/[0.045] dark:hover:bg-white/[0.07] transition-colors shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {!configured ? (
            <div className="px-5 py-8 text-center space-y-4">
              <span className="mx-auto w-12 h-12 rounded-2xl bg-[#FBF2E6] dark:bg-[#2F2316] text-[#B46E1E] dark:text-[#E5B067] flex items-center justify-center">
                <KeyRound className="w-6 h-6" />
              </span>
              <div className="space-y-1.5">
                <h3 className="text-[15px] font-semibold text-[#161918] dark:text-[#EAECEB]">
                  先配置 DeepSeek API Key
                </h3>
                <p className="text-xs leading-relaxed text-[#646E69] dark:text-[#8E9893] max-w-[280px] mx-auto">
                  AI 精讲会拆解词源、考点与例句。填入一次 Key 后，所有词书都能使用。
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAiSettings}
                className="min-h-[44px] px-5 rounded-xl bg-[#124938] hover:bg-[#0D392C] dark:bg-[#236B50] dark:hover:bg-[#2A7C5D] text-white text-[13px] font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <Sparkles className="w-4 h-4" />
                <span>去设置 AI 引擎</span>
              </button>
            </div>
          ) : loading ? (
            <LoadingBody word={word.word} />
          ) : error ? (
            <div className="px-5 py-8 space-y-4 text-center">
              <span className="mx-auto w-12 h-12 rounded-2xl bg-[#FDF0EE] dark:bg-[#351D1B] text-[#B42318] dark:text-[#F49C96] flex items-center justify-center">
                <AlertCircle className="w-6 h-6" />
              </span>
              <div className="space-y-1.5">
                <h3 className="text-[14px] font-semibold text-[#161918] dark:text-[#EAECEB]">
                  生成失败
                </h3>
                <p className="text-xs leading-relaxed text-[#646E69] dark:text-[#8E9893]">
                  {error}
                </p>
              </div>
              <div className="flex items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => load(true)}
                  className="min-h-[44px] px-4 rounded-xl bg-[#124938] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  重试
                </button>
                <button
                  type="button"
                  onClick={onOpenAiSettings}
                  className="min-h-[44px] px-4 rounded-xl bg-black/[0.045] dark:bg-white/[0.07] text-xs font-medium text-[#3A423F] dark:text-[#D1D8D5]"
                >
                  AI 设置
                </button>
              </div>
            </div>
          ) : result ? (
            <div className="px-5 py-4 space-y-5">
              {result.etymology && (
                <section className="space-y-2">
                  <SectionTitle icon={<BookOpenText className="w-3.5 h-3.5" />}>
                    词源拆解
                  </SectionTitle>
                  <p className="text-[13px] leading-[1.7] text-[#333A37] dark:text-[#C8D0CD]">
                    {result.etymology}
                  </p>
                </section>
              )}

              {result.examFocus && (
                <section className="rounded-xl bg-[#FBF7EE] dark:bg-[#2A2418] border border-[#B46E1E]/10 dark:border-[#E5B067]/[0.14] px-3.5 py-3 space-y-1.5">
                  <SectionTitle icon={<Lightbulb className="w-3.5 h-3.5" />}>
                    考研考点
                  </SectionTitle>
                  <p className="text-[12.5px] leading-[1.65] text-[#6B4A1E] dark:text-[#E3C28E]">
                    {result.examFocus}
                  </p>
                </section>
              )}

              {result.collocations.length > 0 && (
                <section className="space-y-2">
                  <SectionTitle icon={<Link2 className="w-3.5 h-3.5" />}>
                    固定搭配
                  </SectionTitle>
                  <ul className="space-y-1.5">
                    {result.collocations.map((item, index) => (
                      <li
                        key={`${item}-${index}`}
                        className="flex items-start gap-2 text-[12.5px] leading-relaxed text-[#333A37] dark:text-[#C8D0CD]"
                      >
                        <span
                          aria-hidden="true"
                          className="mt-[7px] w-1 h-1 rounded-full bg-[#124938] dark:bg-[#6EC49F] shrink-0"
                        />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              {result.synonyms.length > 0 && (
                <section className="space-y-2">
                  <SectionTitle icon={<GitCompareArrows className="w-3.5 h-3.5" />}>
                    近义词辨析
                  </SectionTitle>
                  <div className="rounded-xl border border-black/[0.05] dark:border-white/[0.06] divide-y divide-black/[0.045] dark:divide-white/[0.055] overflow-hidden">
                    {result.synonyms.map((item) => (
                      <div key={item.word} className="px-3 py-2.5 flex items-start gap-2.5">
                        <span className="font-display text-[13px] font-semibold text-[#124938] dark:text-[#6EC49F] shrink-0 pt-0.5 min-w-[64px]">
                          {item.word}
                        </span>
                        <span className="text-[12px] leading-relaxed text-[#4A524E] dark:text-[#B4BDB8]">
                          {item.diff}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {result.examples.length > 0 && (
                <section className="space-y-2">
                  <SectionTitle icon={<Quote className="w-3.5 h-3.5" />}>
                    真题式例句
                  </SectionTitle>
                  <div className="space-y-2">
                    {result.examples.map((example, index) => (
                      <div
                        key={`${example.en}-${index}`}
                        className="rounded-xl bg-[#F7F8F5] dark:bg-[#131A17] px-3.5 py-3 space-y-1.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-[12.5px] leading-[1.65] text-[#202724] dark:text-[#D9E0DC] font-medium">
                            {example.en}
                          </p>
                          <button
                            type="button"
                            onClick={() =>
                              speakText(example.en, {
                                accent: preferences.accent,
                                rate: preferences.speechRate,
                              })
                            }
                            aria-label="朗读例句"
                            className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#646E69] dark:text-[#8E9893] hover:text-[#124938] dark:hover:text-[#6EC49F] hover:bg-black/[0.04] dark:hover:bg-white/[0.06] shrink-0 transition-colors"
                          >
                            <Volume2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {example.zh && (
                          <p className="text-[11.5px] leading-relaxed text-[#646E69] dark:text-[#8E9893]">
                            {example.zh}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              <div className="pt-1 pb-3 flex items-center justify-between gap-2 border-t border-black/[0.05] dark:border-white/[0.06]">
                <span className="text-[10.5px] text-[#9AA29E] dark:text-[#6B7672] font-num">
                  {result.providerLabel} · {result.model}
                </span>
                <button
                  type="button"
                  onClick={() => load(true)}
                  className="min-h-[44px] px-3 rounded-xl text-[11.5px] font-medium text-[#124938] dark:text-[#6EC49F] hover:bg-[#EAF4EF] dark:hover:bg-[#1B3128] inline-flex items-center gap-1 transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  重新生成
                </button>
              </div>
            </div>
          ) : null}
        </div>
    </SheetShell>
  );
};