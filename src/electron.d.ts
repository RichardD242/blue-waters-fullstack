export {};

declare global {
  interface Window {
    blueWaters?: {
      isElectron: true;
      search: (body: Record<string, unknown>) => Promise<{ status: number; body: string }>;
    };
  }
}
