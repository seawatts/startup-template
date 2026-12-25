export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <main className="container mx-auto grid min-h-screen place-items-center px-4 py-8">
      <div className="flex w-full max-w-md flex-col items-center gap-8">
        {children}
      </div>
    </main>
  );
}
