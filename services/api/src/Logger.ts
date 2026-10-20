// SPDX-License-Identifier: AGPL-3.0-or-later

import {createLogger, type Logger as SidraLogger} from '@sidra/logger/src/Logger';

export const Logger = createLogger('sidra-api');

export type Logger = SidraLogger;
