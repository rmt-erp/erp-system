# Add Default Admin Seed Script

## Goal Description
The project currently lacks a default admin user seed, making it impossible to log in initially. I will add a script to seed a default Super Admin user.

## User Review Required
> [!NOTE]
> I will use the following default credentials:
> - **Email**: `admin@example.com`
> - **Password**: `password123`
>
> You should change these immediately after logging in.

## Proposed Changes

### Backend

#### [NEW] [seed-admin.ts](file:///home/roman/Documents/coding/rmt-erp/backend/scripts/seed-admin.ts)
- Create a new script that initializes the NestJS application context.
- Use `UsersService` to check if an admin exists.
- If not, create a user with the `super_admin` role.

#### [MODIFY] [package.json](file:///home/roman/Documents/coding/rmt-erp/backend/package.json)
- Add a new script command: `"seed:admin": "ts-node -r tsconfig-paths/register ./scripts/seed-admin.ts"`

## Verification Plan

### Automated Tests
- Run the seed command:
  ```bash
  cd backend
  npm run seed:admin
  ```
- Verify the output confirms user creation.

### Manual Verification
- Start the backend and frontend.
- Log in with `admin@example.com` / `password123`.
