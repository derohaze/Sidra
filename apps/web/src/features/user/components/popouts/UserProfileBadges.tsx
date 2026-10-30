// SPDX-License-Identifier: AGPL-3.0-or-later

import {Routes} from '@app/app/Routes';

import RuntimeConfig from '@app/features/app/state/RuntimeConfig';
import * as PremiumModalCommands from '@app/features/premium/commands/PremiumModalCommands';
import {getPremiumProductFullName, shouldShowPremiumFeatures} from '@app/features/premium/utils/PremiumUtils';
import FocusRing from '@app/features/ui/focus_ring/FocusRing';
import {Tooltip} from '@app/features/ui/tooltip/Tooltip';
import {handleExternalLinkClick} from '@app/features/ui/utils/NativeUtils';
import styles from '@app/features/user/components/popouts/UserProfileBadges.module.css';
import type {Profile} from '@app/features/user/models/Profile';
import type {User} from '@app/features/user/models/User';
import SidraBadgeStore from '@app/features/user/state/SidraBadgeStore';
import CosmeticCatalogStore from '@app/features/user/state/CosmeticCatalogStore';
import * as DateUtils from '@app/features/user/utils/DateFormatting';
import {getSidraBadge, sidraBadgeImageUrl} from '@app/features/user/utils/SidraBadges';
import {msg} from '@lingui/core/macro';
import {useLingui} from '@lingui/react/macro';
import {PublicUserFlags, UserPremiumTypes} from '@sidra/constants/src/UserConstants';
import {clsx} from 'clsx';
import {observer} from 'mobx-react-lite';
import type React from 'react';
import {useMemo} from 'react';

const STAFF_DESCRIPTOR = msg({
	message: '{productName} Staff',
	comment:
		'Short badge title in the user profile badges popout. Preserve {productName}; it is inserted by code. English locales use Title Case for official badge titles; other locales should use natural local capitalization.',
});
const PARTNER_DESCRIPTOR = msg({
	message: '{productName} Partner',
	comment:
		'Short badge title in the user profile badges popout. Preserve {productName}; it is inserted by code. English locales use Title Case for official badge titles; other locales should use natural local capitalization.',
});
const BUG_HUNTER_DESCRIPTOR = msg({
	message: '{productName} Bug Hunter',
	comment:
		'Short badge title in the user profile badges popout. Preserve {productName}; it is inserted by code. English locales use Title Case for official badge titles; other locales should use natural local capitalization.',
});
const VISIONARY_SINCE_DESCRIPTOR = msg({
	message: '{productName} Visionary since {premiumSinceFormatted}',
	comment:
		'Badge title with a date in the user profile badges popout. Preserve {productName}, {premiumSinceFormatted}; they are inserted by code. English locales use Title Case for the badge title part; other locales should use natural local capitalization.',
});
const VISIONARY_DESCRIPTOR = msg({
	message: '{productName} Visionary',
	comment:
		'Short badge title in the user profile badges popout. Preserve {productName}; it is inserted by code. English locales use Title Case for official badge titles; other locales should use natural local capitalization.',
});
const SUBSCRIBER_SINCE_DESCRIPTOR = msg({
	message: '{premiumProductFullName} subscriber since {premiumSinceFormatted}',
	comment:
		'Badge label with a date in the user profile badges popout. Preserve {premiumProductFullName}, {premiumSinceFormatted}; they are inserted by code. In English, keep "subscriber since" lowercase. Other locales should use natural local capitalization.',
});
const VISIONARY_ID_DESCRIPTOR = msg({
	message: 'Visionary ID {visionaryIdLabel}',
	comment:
		'Short label in the user profile badges popout. Keep it concise. Preserve {visionaryIdLabel}; it is inserted by code.',
});

interface BaseBadge {
	key: string;
	tooltip: string;
	url?: string;
	onClick?: () => void;
}

interface IconBadge extends BaseBadge {
	type: 'icon';
	iconUrl: string;
	/** Sidra badges: larger artwork and a two-line tooltip. */
	sidra?: {name: string; description: string; srcSet: string};
}

interface TextBadge extends BaseBadge {
	type: 'text';
	text: string;
}

type Badge = IconBadge | TextBadge;

interface UserProfileBadgesProps {
	user: User;
	profile: Profile | null;
	isModal?: boolean;
	isMobile?: boolean;
	/** Compact chip for the username line. */
	inline?: boolean;
	/** Read only already-loaded badge data, for saved profile cards. */
	loadData?: boolean;
	badgeIds?: ReadonlyArray<string>;
}

export const UserProfileBadges: React.FC<UserProfileBadgesProps> = observer(
	({user, profile, isModal = false, isMobile = false, inline = false, loadData = true, badgeIds}) => {
		const {i18n} = useLingui();
		const selfHosted = RuntimeConfig.isSelfHosted();
		const showPremium = shouldShowPremiumFeatures();
		const premiumInfoUrl = RuntimeConfig.premiumInfoUrl;
		const sidraBadgeIds = badgeIds ?? (loadData ? SidraBadgeStore.getBadges(user.id) : SidraBadgeStore.getCachedBadges(user.id));
		const cosmeticBadges = loadData ? CosmeticCatalogStore.getItems('badge') : CosmeticCatalogStore.getCachedItems('badge');
		const badges = useMemo(() => {
			const result: Array<Badge> = [];
			const hasPremiumBadge =
				showPremium && profile?.premiumType != null && profile.premiumType !== UserPremiumTypes.NONE;
			for (const id of sidraBadgeIds) {
				if (id === 'subscriber' && hasPremiumBadge) continue;
				const badge = getSidraBadge(id);
				const cosmetic = cosmeticBadges.find((candidate) => candidate.id === id);
				if (!badge && !cosmetic) continue;
				const iconUrl = sidraBadgeImageUrl(id, 64);
				if (!iconUrl) continue;
				const name = badge ? i18n._(badge.name) : cosmetic!.name;
				const description = badge ? i18n._(badge.description) : cosmetic!.description;
				result.push({
					type: 'icon',
					key: `sidra:${id}`,
					iconUrl,
					tooltip: `${name}: ${description}`,
					sidra: {
						name,
						description,
						srcSet: `${sidraBadgeImageUrl(id, 64)} 2x, ${sidraBadgeImageUrl(id, 128)} 3x`,
					},
				});
			}
			if (user.flags & PublicUserFlags.STAFF && !sidraBadgeIds.includes('staff')) {
				result.push({
					type: 'icon',
					key: 'staff',
					iconUrl: sidraBadgeImageUrl('staff', 64),
					tooltip: i18n._(STAFF_DESCRIPTOR, {productName: RuntimeConfig.productName}),
					url: Routes.careers(),
				});
			}
			if (user.flags & PublicUserFlags.PARTNER && !sidraBadgeIds.includes('partner')) {
				result.push({
					type: 'icon',
					key: 'partner',
					iconUrl: sidraBadgeImageUrl('partner', 64),
					tooltip: i18n._(PARTNER_DESCRIPTOR, {productName: RuntimeConfig.productName}),
					url: Routes.partners(),
				});
			}
			if (user.flags & PublicUserFlags.BUG_HUNTER && !sidraBadgeIds.includes('bug_hunter')) {
				result.push({
					type: 'icon',
					key: 'bug_hunter',
					iconUrl: sidraBadgeImageUrl('bug_hunter', 64),
					tooltip: i18n._(BUG_HUNTER_DESCRIPTOR, {productName: RuntimeConfig.productName}),
					url: Routes.bugs(),
				});
			}
			if (showPremium && profile?.premiumType && profile.premiumType !== UserPremiumTypes.NONE) {
				let tooltipText = getPremiumProductFullName();
				let badgeUrl: string | undefined = premiumInfoUrl ?? undefined;
				const badgeOnClick = badgeUrl ? undefined : () => PremiumModalCommands.open();
				if (!selfHosted && profile.premiumType === UserPremiumTypes.LIFETIME) {
					if (profile.premiumSince) {
						const premiumSinceFormatted = DateUtils.getFormattedLongDate(profile.premiumSince);
						tooltipText = i18n._(VISIONARY_SINCE_DESCRIPTOR, {
							productName: RuntimeConfig.productName,
							premiumSinceFormatted,
						});
					} else {
						tooltipText = i18n._(VISIONARY_DESCRIPTOR, {productName: RuntimeConfig.productName});
					}
					badgeUrl = Routes.helpArticle('visionary') ?? undefined;
				} else if (profile.premiumSince) {
					const premiumSinceFormatted = DateUtils.getFormattedLongDate(profile.premiumSince);
					tooltipText = i18n._(SUBSCRIBER_SINCE_DESCRIPTOR, {
						premiumProductFullName: getPremiumProductFullName(),
						premiumSinceFormatted,
					});
				}
				result.push({
					type: 'icon',
					key: 'premium',
					iconUrl: sidraBadgeImageUrl('subscriber', 64),
					tooltip: tooltipText,
					url: badgeUrl,
					onClick: badgeOnClick,
				});
				if (
					!selfHosted &&
					profile.premiumType === UserPremiumTypes.LIFETIME &&
					profile.premiumLifetimeSequence != null
				) {
					const visionaryIdLabel = `#${profile.premiumLifetimeSequence}`;
					result.push({
						type: 'text',
						key: 'premium_sequence',
						text: visionaryIdLabel,
						tooltip: i18n._(VISIONARY_ID_DESCRIPTOR, {visionaryIdLabel}),
						url: badgeUrl,
					});
				}
			}
			return result;
		}, [
			sidraBadgeIds,
			cosmeticBadges,
			selfHosted,
			showPremium,
			premiumInfoUrl,
			user.flags,
			profile?.premiumType,
			profile?.premiumSince,
			profile?.premiumLifetimeSequence,
			i18n.locale,
		]);
		if (badges.length === 0) {
			return null;
		}
		const containerClassName = inline
			? styles.containerInline
			: isModal
				? clsx(styles.containerModal, isMobile ? styles.containerModalMobile : styles.containerModalDesktop)
				: styles.containerPopout;
		const badgeClassName = inline ? styles.badgeInline : isModal && isMobile ? styles.badgeMobile : styles.badgeDesktop;
		const sidraBadgeClassName = inline
			? styles.sidraBadgeInline
			: isModal
				? styles.sidraBadgeModal
				: styles.sidraBadgePopout;
		const isDesktopInteractions = !isMobile;
		const renderInteractiveWrapper = (
			url: string | undefined,
			onClick: (() => void) | undefined,
			children: React.ReactNode,
		) => {
			if (onClick && isDesktopInteractions) {
				return (
					<button
						type="button"
						className={clsx(styles.link, styles.linkButton)}
						onClick={onClick}
						data-flx="user.user-profile-badges.render-interactive-wrapper.button"
					>
						{children}
					</button>
				);
			}
			if (url && isDesktopInteractions) {
				return (
					<a
						href={url}
						target="_blank"
						rel="noopener noreferrer"
						className={styles.link}
						onClick={(event) => handleExternalLinkClick(event, url)}
						data-flx="user.user-profile-badges.render-interactive-wrapper.link"
					>
						{children}
					</a>
				);
			}
			return (
				<div className={styles.link} data-flx="user.user-profile-badges.render-interactive-wrapper.link--2">
					{children}
				</div>
			);
		};
		return (
			<div className={containerClassName} data-flx="user.user-profile-badges.div">
				{badges.map((badge) => {
					const sequenceClassName = isModal && isMobile ? styles.sequenceBadgeMobile : styles.sequenceBadgeDesktop;
					const sidra = badge.type === 'icon' ? badge.sidra : undefined;
					if (sidra) {
						return (
							<Tooltip
								key={badge.key}
								text={() => (
									<div className={styles.sidraTooltip} data-flx="user.user-profile-badges.sidra-tooltip">
										<div className={styles.sidraTooltipName}>{sidra.name}</div>
										<div className={styles.sidraTooltipDescription}>{sidra.description}</div>
									</div>
								)}
								maxWidth="xl"
								data-flx="user.user-profile-badges.sidra-badge-tooltip"
							>
								<FocusRing offset={-2} data-flx="user.user-profile-badges.sidra-focus-ring">
									<div
										className={styles.link}
										role="img"
										aria-label={badge.tooltip}
										tabIndex={isDesktopInteractions ? 0 : undefined}
										data-flx="user.user-profile-badges.sidra-badge"
									>
										<img
											src={(badge as IconBadge).iconUrl}
											srcSet={sidra.srcSet}
											alt=""
											draggable={false}
											className={sidraBadgeClassName}
											data-badge-id={badge.key.slice('sidra:'.length)}
											data-flx="user.user-profile-badges.sidra-img"
										/>
									</div>
								</FocusRing>
							</Tooltip>
						);
					}
					const badgeContent =
						badge.type === 'icon' ? (
							<img
								src={badge.iconUrl}
								alt={badge.tooltip}
								className={badgeClassName}
								data-flx="user.user-profile-badges.img"
							/>
						) : (
							<span
								className={clsx(styles.sequenceBadge, sequenceClassName)}
								aria-hidden="true"
								data-flx="user.user-profile-badges.sequence-badge"
							>
								{badge.text}
							</span>
						);
					return (
						<Tooltip key={badge.key} text={badge.tooltip} maxWidth="xl" data-flx="user.user-profile-badges.tooltip">
							<FocusRing offset={-2} data-flx="user.user-profile-badges.focus-ring">
								{renderInteractiveWrapper(badge.url, badge.onClick, badgeContent)}
							</FocusRing>
						</Tooltip>
					);
				})}
			</div>
		);
	},
);
