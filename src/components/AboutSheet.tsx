import React, { useState } from 'react';
import { Check, Copy, Mail } from 'lucide-react';
import { SheetShell } from './SheetShell';

/** Where feedback goes. Kept in one place so it is a single edit to change. */
export const FEEDBACK_EMAIL = 'hov780898@gmail.com';

/** Shown in the donate sheet. Replace with the real WeChat QR when available. */
const WECHAT_QR_SRC = '/donate-wechat.png';

interface AboutSheetProps {
  onClose: () => void;
  onNotify: (message: string) => void;
}

/**
 * About / feedback / donate sheet, opened from 偏好设置 → 关于与反馈.
 *
 * The WeChat QR is a static file under `public/`, so the same build works on the
 * web and inside the Android WebView without a network round-trip. If the file is
 * missing the image simply fails to load and the caption still explains what to
 * do — there is no broken-image icon because we hide it on error.
 */
export const AboutSheet: React.FC<AboutSheetProps> = ({ onClose, onNotify }) => {
  const [copied, setCopied] = useState(false);
  const [qrFailed, setQrFailed] = useState(false);

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(FEEDBACK_EMAIL);
      setCopied(true);
      onNotify('邮箱已复制');
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify(`请手动复制：${FEEDBACK_EMAIL}`);
    }
  };

  return (
    <SheetShell
      label="关于与反馈"
      onClose={onClose}
      panelClassName="max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-2xl overflow-hidden pb-safe"
      handleClassName="sm:hidden"
    >
      <div className="px-5 pb-3 border-b border-black/[0.055] dark:border-white/[0.065]">
        <h2 className="folio-section-title text-[16px] text-[#161918] dark:text-[#EAECEB]">
          关于 Folio
        </h2>
        <p className="mt-1 text-[11.5px] leading-relaxed text-[#646E69] dark:text-[#8A9490]">
          一个人的小项目。问题、想法、词书纠错都欢迎直接写信。
        </p>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-black/[0.055] dark:divide-white/[0.065]">
        {/* Feedback */}
        <section className="px-5 py-4 space-y-2.5">
          <div className="flex items-center gap-2">
            <Mail className="w-4 h-4 shrink-0 text-[#124938] dark:text-[#6EC49F]" />
            <h3 className="text-[13px] font-semibold text-[#161918] dark:text-[#EAECEB]">
              意见反馈
            </h3>
          </div>
          <p className="text-[11.5px] leading-relaxed text-[#646E69] dark:text-[#8A9490]">
            描述得越具体越好：哪一页、点了什么、期望看到什么。附上截图会更快定位。
          </p>
          <div className="flex items-center gap-2">
            <a
              href={`mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent('Folio 反馈')}`}
              className="flex-1 min-h-[44px] px-3 rounded-xl folio-card hover:bg-[#FAFAF8] dark:hover:bg-[#1C211F] flex items-center gap-2 text-[12.5px] font-medium text-[#161918] dark:text-[#EAECEB] transition-colors"
            >
              <span className="truncate font-num">{FEEDBACK_EMAIL}</span>
            </a>
            <button
              type="button"
              onClick={() => void copyEmail()}
              aria-label="复制反馈邮箱"
              className="min-h-[44px] min-w-[44px] px-3 rounded-xl bg-[#124938] dark:bg-[#236B50] text-white text-[12px] font-semibold flex items-center gap-1.5 shrink-0 transition-colors"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5" strokeWidth={2.6} />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copied ? '已复制' : '复制'}</span>
            </button>
          </div>
        </section>

        {/* Donate */}
        <section className="px-5 py-4 space-y-3">
          <h3 className="text-[13px] font-semibold text-[#161918] dark:text-[#EAECEB]">
            请我喝杯咖啡
          </h3>
          <p className="text-[11.5px] leading-relaxed text-[#646E69] dark:text-[#8A9490]">
            Folio 完全免费、无广告，也不会上传你的学习数据。如果它帮到了你，可以扫码支持一下服务器和后续更新。
          </p>

          <div className="flex flex-col items-center gap-2 pt-1">
            <div className="w-[196px] h-[196px] rounded-2xl overflow-hidden bg-white border border-black/[0.07] dark:border-white/[0.09] flex items-center justify-center">
              {qrFailed ? (
                <span className="px-4 text-center text-[11px] leading-relaxed text-[#98A09B] dark:text-[#6F7975]">
                  收款码暂未配置
                </span>
              ) : (
                <img
                  src={WECHAT_QR_SRC}
                  alt="微信赞赏收款码"
                  width={196}
                  height={196}
                  className="w-full h-full object-contain"
                  onError={() => setQrFailed(true)}
                />
              )}
            </div>
            <span className="text-[11px] text-[#828A86] dark:text-[#8E9A94]">
              微信扫一扫 · 金额随意
            </span>
          </div>
        </section>
      </div>
    </SheetShell>
  );
};
