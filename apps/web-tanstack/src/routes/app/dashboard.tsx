import { createFileRoute } from '@tanstack/react-router';
import Page from '~/app/(app)/app/dashboard/page';

export const Route = createFileRoute('/app/dashboard')({ component: Page });
