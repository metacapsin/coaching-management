import React from 'react';
import { AuthPage } from './AuthPage';

// The own page of the Super Admin (/super): it is not a tab of the sign in of the website any more. The first time it creates the Super Admin,
// then it signs in with the email and the password.
export const SuperLoginPage: React.FC = () => <AuthPage only="super" />;
