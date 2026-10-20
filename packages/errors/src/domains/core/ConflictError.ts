// SPDX-License-Identifier: AGPL-3.0-or-later

import {statusError} from '@sidra/errors/src/SidraError';

export class ConflictError extends statusError(409) {}
