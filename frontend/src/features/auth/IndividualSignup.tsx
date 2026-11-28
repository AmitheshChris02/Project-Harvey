import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { individualSignupSchema, type IndividualSignupInput } from './schemas';

export default function IndividualSignup() {
  const { register: createAccount } = useAuth();
  const navigate = useNavigate();
  const [submitError, setSubmitError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<IndividualSignupInput>({ resolver: zodResolver(individualSignupSchema), mode: 'onBlur' });
  const submit = async (values: IndividualSignupInput) => {
    setSubmitError('');
    try {
    const user = await createAccount({ name: values.fullName, email: values.email, password: values.password, accountType: 'INDIVIDUAL', organizationName: `Individual — ${values.fullName}` });
    navigate(user.defaultWorkspace === 'marketplace' ? '/dashboard' : `/${user.defaultWorkspace}`, { replace: true });
    } catch (error) {
      setSubmitError(error instanceof Error && error.message === 'Failed to fetch' ? 'The account service is offline. Start the backend and try again.' : error instanceof Error ? error.message : 'Unable to create your account.');
    }
  };
  return <form className="space-y-3" onSubmit={handleSubmit(submit)}>
    <Input label="Full name" error={errors.fullName?.message} {...register('fullName')} />
    <Input label="Email" type="email" error={errors.email?.message} {...register('email')} />
    <Input label="Phone" placeholder="+919876543210" error={errors.phone?.message} {...register('phone')} />
    <Input label="PAN" className="uppercase" error={errors.pan?.message} {...register('pan')} />
    <Input label="Password" type="password" passwordToggle error={errors.password?.message} {...register('password')} />
    <Input label="Confirm password" type="password" passwordToggle error={errors.confirmPassword?.message} {...register('confirmPassword')} />
    {submitError && <p role="alert" className="text-xs text-red-600">{submitError}</p>}
    <Button className="w-full" type="submit" loading={isSubmitting}>Create investor account</Button>
  </form>;
}
