import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  Mic,
  MicOff,
  Sparkles,
} from 'lucide-react';
import { type ParsedFieldNote, parseFieldVoiceNote } from '../services/fieldParserAiService';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceFieldAssistantProps {
  defaultExpanded?: boolean;
  onApplyParsed: (parsed: ParsedFieldNote) => void;
}

export const VoiceFieldAssistant: React.FC<VoiceFieldAssistantProps> = ({
  defaultExpanded = true,
  onApplyParsed,
}) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [noteText, setNoteText] = useState('');
  const [interimText, setInterimText] = useState('');
  const [listening, setListening] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastSummary, setLastSummary] = useState<string | null>(null);
  const [detectedSignals, setDetectedSignals] = useState<string[]>([]);

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown })
        .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
    );

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore teardown stop error
      }
    };
  }, []);

  const toggleListening = () => {
    setErrorMsg(null);
    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop failure
      }
      setListening(false);
      setInterimText('');
      return;
    }

    if (!speechSupported) {
      setErrorMsg('เบราว์เซอร์นี้ไม่รองรับการพิมพ์ด้วยเสียง กรุณาพิมพ์ข้อความเหตุการณ์ด้านล่างแทน');
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstanceLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstanceLike;
    };
    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) return;

    try {
      const rec = new SpeechCtor();
      rec.lang = 'th-TH';
      rec.continuous = true;
      rec.interimResults = true;

      rec.onresult = (event) => {
        let finalAdded = '';
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const chunk = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalAdded += chunk;
          } else {
            interim += chunk;
          }
        }
        if (finalAdded.trim()) {
          setNoteText((prev) =>
            `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${finalAdded.trim()}`.slice(0, 1500)
          );
        }
        setInterimText(interim.trim());
      };

      rec.onerror = (ev) => {
        if (ev.error === 'not-allowed') {
          setErrorMsg('กรุณาอนุญาตการใช้ไมโครโฟนบนเบราว์เซอร์ก่อนบันทึกเสียง');
        } else if (ev.error !== 'aborted') {
          setErrorMsg('การรับเสียงขัดข้องชั่วคราว กรุณาลองพูดใหม่หรือพิมพ์ข้อความเพิ่มเติม');
        }
        setListening(false);
        setInterimText('');
      };

      rec.onend = () => {
        setListening(false);
        setInterimText('');
      };

      recognitionRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setErrorMsg('ไม่สามารถเปิดใช้งานไมโครโฟนได้ในขณะนี้');
      setListening(false);
    }
  };

  const handleExtractFields = async () => {
    const combined = `${noteText} ${interimText}`.trim();
    if (combined.length < 6) {
      setErrorMsg('กรุณาพูดหรือพิมพ์รายละเอียดเหตุการณ์อย่างน้อย 6 ตัวอักษร');
      return;
    }

    if (listening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore stop failure
      }
      setListening(false);
      setInterimText('');
      setNoteText(combined);
    }

    setParsing(true);
    setErrorMsg(null);
    setLastSummary(null);
    setDetectedSignals([]);

    try {
      const parsed = await parseFieldVoiceNote(combined);
      onApplyParsed(parsed);
      setLastSummary(parsed.conciseSummary || 'ถอดข้อมูลลงแบบฟอร์มเรียบร้อยแล้ว');
      setDetectedSignals(parsed.detectedSignals || []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถถอดข้อความด้วย AI ได้');
    } finally {
      setParsing(false);
    }
  };

  return (
    <div className="mb-4 rounded-xl border border-sky-200 bg-sky-50/50 dark:border-sky-900/60 dark:bg-sky-950/25">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-sky-600 text-white">
            <Mic className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              บันทึกด่วนด้วยเสียงและให้ AI ถอดข้อมูลลงแบบฟอร์ม (ภาษาไทย)
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              พูดหรือพิมพ์สรุปเหตุการณ์หน้างาน เพื่อเติมข้อมูลถนน ยานพาหนะ พฤติกรรมเสี่ยง และความรุนแรงอัตโนมัติ
            </p>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-slate-500" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-slate-500" />
        )}
      </button>

      {expanded && (
        <div className="space-y-3 border-t border-sky-200/70 px-4 py-3.5 dark:border-sky-900/50">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={toggleListening}
              disabled={parsing}
              className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                listening
                  ? 'bg-red-600 text-white hover:bg-red-500'
                  : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {listening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              <span>{listening ? 'หยุดฟังเสียงไมโครโฟน' : 'กดเพื่อพูดบันทึกเหตุการณ์'}</span>
            </button>

            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              PDPA: ห้ามพูดหรือพิมพ์ชื่อ-สกุล / เลขบัตรประชาชนในช่อง AI
            </span>
          </div>

          <textarea
            rows={2}
            maxLength={1500}
            value={interimText ? `${noteText} ${interimText}`.trim() : noteText}
            onChange={(e) => {
              setInterimText('');
              setNoteText(e.target.value);
            }}
            placeholder="ตัวอย่าง: เวลา 22:30 น. มอเตอร์ไซค์ชนท้ายกระบะ แยกเกษตร ถ.พหลโยธิน กรุงเทพ ชายอายุ 25 ปี ไม่สวมหมวก ได้กลิ่นสุรา สาหัส กู้ชีพ 1669 นำส่ง Admit"
            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-600 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono text-[11px] tabular-nums text-slate-400">
              {noteText.length}/1500 ตัวอักษร
              {listening ? ' · กำลังรับเสียงภาษาไทย...' : ''}
            </span>
            <div className="flex items-center gap-2">
              {noteText && (
                <button
                  type="button"
                  onClick={() => {
                    setNoteText('');
                    setInterimText('');
                    setLastSummary(null);
                    setDetectedSignals([]);
                  }}
                  className="min-h-[36px] rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                >
                  ล้างข้อความ
                </button>
              )}
              <button
                type="button"
                disabled={parsing || (`${noteText} ${interimText}`.trim().length < 6)}
                onClick={() => void handleExtractFields()}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-sky-600 px-3.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {parsing ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Sparkles className="h-3.5 w-3.5" />
                )}
                <span>{parsing ? 'กำลังถอดข้อมูล...' : 'ให้ AI ถอดข้อมูลลงแบบฟอร์ม'}</span>
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-300">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {lastSummary && (
            <div className="space-y-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2.5 text-xs text-emerald-900 dark:border-emerald-900/50 dark:bg-emerald-950/30 dark:text-emerald-200">
              <div className="flex items-start gap-2 font-medium">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>สรุปเหตุการณ์: {lastSummary}</span>
              </div>
              {detectedSignals.length > 0 && (
                <p className="pl-6 text-[11px] text-emerald-800 dark:text-emerald-300">
                  ข้อมูลที่ถอดลงฟอร์มแล้ว: {detectedSignals.join(' · ')} (กรุณาตรวจสอบก่อนบันทึก)
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
