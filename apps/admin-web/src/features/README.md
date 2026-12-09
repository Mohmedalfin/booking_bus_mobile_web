# Features (admin web)

Satu folder per menu AD di PRD: `auth`, `dashboard`, `bookings`, `fleet`, `catalog`, `customers`, `schedule`, `payments`, `reports`, `settings`.
Tiap fitur memegang pages, components, hooks (TanStack Query) dan form (React Hook Form). Data bisnis hanya lewat API `/api/v1`; Firebase client hanya untuk Auth (`src/config/firebase.ts`). AD-10 tracking P1 setelah approval.
