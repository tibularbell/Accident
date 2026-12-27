import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  parsedDetail: {
    error?: string;
    operationType?: string;
    path?: string | null;
  } | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
      parsedDetail: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let parsedDetail: ErrorBoundaryState['parsedDetail'] = null;
    try {
      parsedDetail = JSON.parse(error.message) as ErrorBoundaryState['parsedDetail'];
    } catch {
      parsedDetail = null;
    }
    return {
      hasError: true,
      errorMessage: error.message,
      parsedDetail,
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
          <div className="w-full max-w-lg rounded-xl border border-red-200 bg-white p-6 shadow-sm dark:border-red-900/50 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600 dark:bg-red-950/60 dark:text-red-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  เกิดข้อผิดพลาดในการเข้าถึงข้อมูลคลาวด์
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  {this.state.parsedDetail?.error || this.state.errorMessage}
                </p>
                {this.state.parsedDetail?.path && (
                  <p className="mt-2 font-mono text-xs text-slate-500 dark:text-slate-400">
                    การดำเนินการ: {this.state.parsedDetail.operationType} · เส้นทาง: {this.state.parsedDetail.path}
                  </p>
                )}
              </div>
            </div>
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500"
              >
                <RotateCcw className="h-4 w-4" />
                <span>โหลดหน้าใหม่</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
