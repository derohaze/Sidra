import {describe, expect, it} from 'vitest';
import {getBannerCutoutCx} from './UserProfileSurfaceGeometry';

describe('getBannerCutoutCx', () => {
	it('mirrors the cutout horizontally for right-to-left layouts', () => {
		const cutout = {cx: 50, viewBoxWidthPx: 300};
		expect(getBannerCutoutCx(cutout, 'ltr')).toBe(50);
		expect(getBannerCutoutCx(cutout, 'rtl')).toBe(250);
	});
});
