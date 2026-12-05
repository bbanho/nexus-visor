import { LogOut } from 'lucide-react';
import type { OAuthUserProfile } from '../types/nexus';

interface GoogleSignInButtonProps {
  profile: OAuthUserProfile | null;
  hasInMemoryToken: boolean;
  busy: boolean;
  errorMessage?: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function GoogleSignInButton({
  profile,
  hasInMemoryToken,
  busy,
  errorMessage,
  onSignIn,
  onSignOut,
}: GoogleSignInButtonProps) {
  if (profile && hasInMemoryToken) {
    return (
      <div className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-50/70 dark:bg-[#172236] px-3 py-1.5 text-xs">
        <div className="flex flex-col">
          <span className="font-semibold text-slate-900 dark:text-[#DCE4F0]">
            {profile.name}
          </span>
          <span className="font-mono text-[11px] text-emerald-700 dark:text-[#34D399]">
            OAuth Web ativo em RAM · {profile.email}
          </span>
        </div>
        <button
          type="button"
          onClick={onSignOut}
          aria-label="Desconectar sessão Google OAuth"
          className="inline-flex items-center gap-1 rounded border border-slate-300 dark:border-[#26334D] bg-white dark:bg-[#0B111E] px-2 py-1 text-xs font-medium text-slate-700 dark:text-[#DCE4F0] hover:bg-slate-50 dark:hover:bg-[#1E2C47]"
        >
          <LogOut className="w-3 h-3" aria-hidden="true" />
          <span>Sair</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <button
        type="button"
        onClick={onSignIn}
        disabled={busy}
        className="inline-flex items-center gap-2.5 rounded-lg border border-slate-300 dark:border-[#384B6E] bg-white dark:bg-[#172236] hover:bg-slate-50 dark:hover:bg-[#1E2C47] px-3.5 py-2 text-xs font-medium text-slate-900 dark:text-[#DCE4F0] whitespace-nowrap shrink-0 transition-colors disabled:opacity-50"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 48 48"
          aria-hidden="true"
          className="shrink-0"
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
        </svg>
        <span>
          {busy
            ? 'Autenticando Google...'
            : profile
              ? `Renovar token OAuth (${profile.email})`
              : 'Conectar Google (Gemini OAuth Web)'}
        </span>
      </button>
      {errorMessage && (
        <p className="text-xs text-red-700 dark:text-[#F87171]">{errorMessage}</p>
      )}
    </div>
  );
}
