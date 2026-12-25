import { createFileRoute } from '@tanstack/react-router';
import Page from '~/app/(auth)/sign-in/page';

export const Route = createFileRoute('/_auth/sign-in')({ component: Page });
