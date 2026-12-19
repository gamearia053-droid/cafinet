import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'خطای غیرمنتظره‌ای در برنامه رخ داد.',
    };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendlyText = 'در بارگذاری این بخش مشکلی پیش آمد. لطفاً صفحه را تازه‌سازی کنید.';
    if (this.state.message.includes('Missing or insufficient permissions')) {
      friendlyText = 'دسترسی به این بخش برای حساب کاربری فعلی مجاز نیست.';
    }

    return (
      <div className="min-h-screen bg-[#F4F6F9] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8 text-center">
          <div className="mx-auto w-12 h-12 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center mb-4">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-semibold text-slate-900 mb-2">خطا در اجرای نرم‌افزار</h1>
          <p className="text-sm text-slate-600 leading-relaxed mb-6">{friendlyText}</p>
          <button
            onClick={() => window.location.reload()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 transition-colors"
          >
            <RotateCcw className="w-4 h-4" />
            بارگذاری مجدد
          </button>
        </div>
      </div>
    );
  }
}
