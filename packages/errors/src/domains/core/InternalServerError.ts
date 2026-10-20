// SPDX-License-Identifier: AGPL-3.0-or-later

import {statusError} from '@sidra/errors/src/SidraError';

export class InternalServerError extends statusError(500, false) {}
