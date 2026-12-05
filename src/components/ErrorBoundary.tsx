import { Component, ErrorInfo, ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public state: ErrorBoundaryState = { hasError: false };

  public static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application error caught by boundary:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div
          dir="rtl"
          className="flex min-h-dvh flex-col items-center justify-center bg-[#070506] px-6 text-center text-[#F5E6D3]"
        >
          <div className="max-w-md space-y-5 rounded-2xl border border-[#C5A059]/30 bg-[#0B0708]/85 p-8">
            <h1 className="font-display text-2xl text-[#F5E6D3]">پناهگاه برای لحظه‌ای در سکوت است</h1>
            <p className="font-body text-sm leading-7 text-[#F5E6D3]/80">
              خطایی رخ داد. لطفاً صفحه را دوباره بارگذاری کن.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="royal-pulse-btn inline-flex min-h-[44px] items-center justify-center rounded-xl px-6 py-2.5 font-body text-sm font-semibold cursor-pointer"
            >
              بارگذاری مجدد
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
