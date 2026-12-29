<?php

declare(strict_types=1);

namespace Dmitryisaenko\LaraFoundry\Authorization\Http\Requests;

use Dmitryisaenko\LaraFoundry\Authorization\Models\Role;
use Dmitryisaenko\LaraFoundry\Authorization\Support\PermissionCatalog;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * Create a custom company role.
 *
 * Shapes input only. Authorization (the `roles.create` gate) and the server-set
 * flags (is_custom/is_global/is_template/company_id/created_by_id) live in the
 * controller — they must NEVER come from the request, or a member could forge a
 * global or cross-company role.
 *
 * Permissions are constrained to the known catalog so an attacker cannot attach an
 * arbitrary slug that some future gate might honour.
 */
class StoreRoleRequest extends FormRequest
{
    public function authorize(): bool
    {
        return $this->user() !== null;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:1000'],
            'permissions' => ['array'],
            'permissions.*' => ['string', Rule::in(app(PermissionCatalog::class)->slugs())],
        ];
    }

    /**
     * No granting beyond one's own authority (as in EmployeeAccessController): somebody
     * let to edit roles could otherwise write any power into the role they hold. What
     * the role has already may stay, whoever saves it.
     *
     * @return list<callable>
     */
    public function after(): array
    {
        return [function (Validator $validator): void {
            $company = $this->user()?->getActiveCompany();
            if ($company === null || $validator->errors()->isNotEmpty()) {
                return;
            }
            $has = $this->route('role') === null ? collect() : (Role::query()->where('company_id', $company->getKey())->find($this->route('role'))?->permissions()->pluck('slug') ?? collect());
            $added = collect($this->input('permissions', []))->diff($has);

            if ($added->diff($this->user()->getAllPermissions($company))->isNotEmpty()) {
                $validator->errors()->add('permissions', __('larafoundry::authorization.permission_not_held'));
            }
        }];
    }
}
