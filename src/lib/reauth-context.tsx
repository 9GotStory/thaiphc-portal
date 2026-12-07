import { createContext, useContext, type ReactNode } from "react";

const defaultReauthenticate = () => {
  window.location.reload();
};

const ReauthContext = createContext<() => void>(defaultReauthenticate);

export function ReauthProvider({
  onReauthenticate,
  children,
}: {
  onReauthenticate?: () => void;
  children: ReactNode;
}) {
  return (
    <ReauthContext.Provider value={onReauthenticate ?? defaultReauthenticate}>
      {children}
    </ReauthContext.Provider>
  );
}

export function useReauthenticate(): () => void {
  return useContext(ReauthContext);
}
