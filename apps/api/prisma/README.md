# Schema scope

User/Role is an initial identity scaffold only. No migration or seed exists.
Do not expose a public role choice or default admin credentials.

Complete auth_sessions, customer_profiles and reset tokens with the auth feature.
Booking/payment/scheduling schema must implement section 4 and the custom SQL
constraints in section 5 of docs/03-system-architecture.md after feature review.
Do not treat Prisma generate or validate as migration verification.
