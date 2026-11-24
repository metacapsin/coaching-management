import React from 'react';
import { AuthPage } from './AuthPage';

// The own page of the Super Admin (/super): it is not a tab of the sign in of the website any more. The first time it creates the Super Admin,
// then it signs in (password, then the code from the email).
export const SuperLoginPage: React.FC = () => <AuthPage only="super" />;
