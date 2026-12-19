export {};

declare global {
  interface Window {
    electron?: {
      isElectron: true;
      /** live search suggestions, always resolves (empty array on any error) */
      suggest: (query: string) => Promise<string[]>;
    };
  }
}
