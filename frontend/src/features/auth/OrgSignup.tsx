import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Input, Select } from '../../components/ui';
import { useAuth } from '../../contexts/AuthContext';
import { orgSignupSchema, type OrgSignupInput } from './schemas';

export default function OrgSignup() {
  const { register: createAccount } = useAuth(); const navigate = useNavigate(); const [submitError, setSubmitError] = useState('');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<OrgSignupInput>({ resolver: zodResolver(orgSignupSchema), mode: 'onBlur' });
  const submit = async (v: OrgSignupInput) => { try { setSubmitError(''); await createAccount({ name: v.fullName, email: v.email, password: v.password, accountType: 'ORGANIZATION', organizationName: v.orgName }); navigate('/dashboard', { replace: true }); } catch (error) { setSubmitError(error instanceof Error && error.message === 'Failed to fetch' ? 'The account service is offline. Start the backend and try again.' : error instanceof Error ? error.message : 'Unable to create your account.'); } };
  return <form className="space-y-3" onSubmit={handleSubmit(submit)}>
    <Input label="Full name" error={errors.fullName?.message} {...register('fullName')} /><Input label="Work email" type="email" error={errors.email?.message} {...register('email')} /><Input label="Phone" error={errors.phone?.message} {...register('phone')} />
    <Input label="Organization name" error={errors.orgName?.message} {...register('orgName')} /><Select label="Organization type" error={errors.orgType?.message} {...register('orgType')} options={[{ value: '', label: 'Select type' }, { value: 'MSME', label: 'MSME' }, { value: 'CORPORATE', label: 'Corporate' }, { value: 'FINANCIAL_INSTITUTION', label: 'Financial institution' }, { value: 'MUNICIPAL_BODY', label: 'Municipal body' }, { value: 'OTHER', label: 'Other' }]} />
    <Input label="GSTIN" className="uppercase" error={errors.gstin?.message} {...register('gstin')} /><Input label="PAN" className="uppercase" error={errors.pan?.message} {...register('pan')} /><Input label="Registered address" error={errors.address?.message} {...register('address')} />
    <Input label="Password" type="password" passwordToggle error={errors.password?.message} {...register('password')} /><Input label="Confirm password" type="password" passwordToggle error={errors.confirmPassword?.message} {...register('confirmPassword')} />{submitError && <p role="alert" className="text-xs text-red-600">{submitError}</p>}
    <Button className="w-full" type="submit" loading={isSubmitting}>Create organization account</Button>
  </form>;
}
