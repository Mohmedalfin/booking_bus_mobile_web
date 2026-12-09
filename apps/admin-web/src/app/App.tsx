import { useQuery } from "@tanstack/react-query";
import { Route, Routes } from "react-router";
import { apiGet } from "../api/client";

function SetupPage() {
  const health = useQuery({
    queryKey: ["health", "live"],
    queryFn: () => apiGet<{ status: string }>("/health/live"),
  });
  return (
    <main className="min-h-screen bg-slate-50 px-6 py-20 text-slate-900">
      <section className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-8">
        <p className="text-sm font-semibold text-blue-700">MAHENDRA BOOKING</p>
        <h1 className="mt-3 text-3xl font-bold">Administrator</h1>
        <p className="mt-4 text-slate-600">
          Fondasi aplikasi siap untuk pengembangan fitur.
        </p>
        <p className="mt-6 text-sm" role="status">
          {health.isPending
            ? "Memeriksa koneksi API…"
            : health.isError
              ? "API belum tersedia. Jalankan server API terlebih dahulu."
              : "API terhubung."}
        </p>
      </section>
    </main>
  );
}
export function App() {
  return (
    <Routes>
      <Route path="/" element={<SetupPage />} />
      <Route path="*" element={<p>Halaman tidak ditemukan.</p>} />
    </Routes>
  );
}
