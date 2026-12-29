<?php

declare(strict_types=1);

/*
|--------------------------------------------------------------------------
| LaraFoundry authorization strings (namespace: larafoundry::authorization)
|--------------------------------------------------------------------------
| Owned by the core so RBAC ships localised out of the box. Hosts override via
| `vendor:publish --tag=larafoundry-lang`.
*/

return [

    'role_created' => 'Role created.',
    'role_updated' => 'Role updated.',
    'role_deleted' => 'Role deleted.',
    'permission_not_held' => 'You cannot add a permission you do not have yourself to a role.',

    'roles_assigned' => 'Roles updated.',
    'permissions_updated' => 'Permissions updated.',

];
