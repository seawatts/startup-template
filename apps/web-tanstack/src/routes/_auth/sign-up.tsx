import { createFileRoute } from '@tanstack/react-router';
import Page from '~/app/(auth)/sign-up/page';

export const Route = createFileRoute('/_auth/sign-up')({ component: Page });
