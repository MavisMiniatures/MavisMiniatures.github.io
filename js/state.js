import { setContestBadgeOverrides } from './badges.js';
import { buildFilterSearch, buildModalSearch, buildShareUrl } from './filters.js';
import { t } from './i18n.js';
import { createStore } from './store.js';

export function getFallbackSvgUrl() {
  return (
    'data:image/svg+xml;charset=UTF-8,' +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300">' +
        '<rect width="400" height="300" fill="#e9dec7"/>' +
        '<path d="M160 215l22-72-18-12 10-38c4-14 14-23 26-23s22 9 26 23l10 38-18 12 22 72z" fill="#cbb799"/>' +
        '<circle cx="200" cy="52" r="18" fill="#cbb799"/>' +
        `<text x="200" y="255" text-anchor="middle" font-family="Georgia,serif" font-size="18" fill="#7a200d">${t('common.imageUnavailable')}</text>` +
        '</svg>'
    )
  );
}

export const FALLBACK_SVG_URL = getFallbackSvgUrl();

export function isSafeImageUrl(url) {
  const value = String(url ?? '').trim();
  return (
    value.startsWith('https://') || value.startsWith('http://') || value.startsWith('data:image/')
  );
}

export function resolveImageUrl(url) {
  return isSafeImageUrl(url) ? url : getFallbackSvgUrl();
}

export const store = createStore();

export const state = {
  user: null,
  profile: null,
  pendingCount: 0,
  authMode: 'signin',
  pendingConfirmEmail: '',
  initialCallbackHandled: false,
  miniatures: [],
  miniaturesById: new Map(),
  serverSearchActive: false,
  serverFacets: null,
  serverFilteredStats: null,
  serverTotalCount: 0,
  serverFilteredCount: 0,
  serverTotalPages: 1,
  contestWinsByMiniId: new Map(),
  contests: [],
  winningMiniatures: [],
  loans: [],
  availability: new Map(),
  loansTableMissing: false,
  loansTab: 'incoming',
  detailBorrowMode: 'request',
  filters: {
    query: '',
    owners: [],
    creatureType: '',
    size: '',
    system: '',
    location: '',
    availability: '',
    visibility: '',
    tags: [],
    tagMode: 'and',
    sortBy: 'name-asc',
    favouritesOnly: false,
    libraryId: '',
  },
  contributorsByName: new Map(),
  favouriteIds: new Set(),
  followedUserIds: new Set(),
  libraries: [],
  collectionsSource: 'local',
  sharedLibrary: null,
  filtersSectionOpen: false,
  ownerAutocompleteOpen: false,
  ownerAutocompleteQuery: '',
  ownerAutocompleteDirty: false,
  ownerAutocompleteHighlight: -1,
  tagSearch: '',
  tagSectionOpen: false,
  currentPage: 1,
  filteredMiniatures: [],
  visibleMiniatures: [],
  selectedMiniature: null,
  detailImageIndex: 0,
  dataLoaded: false,
  pendingModalRoute: null,
  borrowBag: [],
  statsBarOpen: false,
  lastLiveRefreshAt: 0,
  liveUnsubscribe: null,
  editorTags: [],
  editorFile: null,
  editorImages: [],
  editorActiveImageIndex: 0,
  editorPreviousAdditionalImages: [],
  editorExistingImagePath: null,
  editorExistingThumbnailUrl: null,
  editorExistingThumbnailPath: null,
  aiAnalyzing: false,
  aiUndoSnapshot: null,
  cameraStream: null,
  cameraFacing: 'environment',
  faqTab: 'faq',
  feedbackItems: [],
  feedbackTableMissing: false,
  feedbackFile: null,
};

export const els = {
  siteBrandGroup: document.getElementById('siteBrandGroup'),
  communityMenuWrap: document.getElementById('communityMenuWrap'),
  communityMenuBtn: document.getElementById('communityMenuBtn'),
  communityPendingBadge: document.getElementById('communityPendingBadge'),
  communityMenuDropdown: document.getElementById('communityMenuDropdown'),
  lfgOpenBtn: document.getElementById('lfgOpenBtn'),
  forumOpenBtn: document.getElementById('forumOpenBtn'),
  contestsOpenBtn: document.getElementById('contestsOpenBtn'),
  decorationsPreviewDivider: document.getElementById('decorationsPreviewDivider'),
  decorationsPreviewBtn: document.getElementById('decorationsPreviewBtn'),
  decorationsPreviewPage: document.getElementById('decorationsPreviewPage'),
  decorationsPreviewTitle: document.getElementById('decorationsPreviewTitle'),
  decorationsPreviewShareBtn: document.getElementById('decorationsPreviewShareBtn'),
  decorationsPreviewCloseBtn: document.getElementById('decorationsPreviewCloseBtn'),
  decorationsPreviewTabs: document.getElementById('decorationsPreviewTabs'),
  decorationsPreviewSearch: document.getElementById('decorationsPreviewSearch'),
  decorationsPreviewUnusedBtn: document.getElementById('decorationsPreviewUnusedBtn'),
  decorationsPreviewSizeBtn: document.getElementById('decorationsPreviewSizeBtn'),
  decorationsPreviewContent: document.getElementById('decorationsPreviewContent'),
  messagesOpenBtn: document.getElementById('messagesOpenBtn'),
  userBadge: document.getElementById('userBadge'),
  loansOpenBtn: document.getElementById('loansOpenBtn'),
  manageUsersBtn: document.getElementById('manageUsersBtn'),
  addMiniBtn: document.getElementById('addMiniBtn'),
  loginOpenBtn: document.getElementById('loginOpenBtn'),
  accountMenuWrap: document.getElementById('accountMenuWrap'),
  accountMenuBtn: document.getElementById('accountMenuBtn'),
  accountMenuAvatar: document.getElementById('accountMenuAvatar'),
  accountMenuDropdown: document.getElementById('accountMenuDropdown'),
  logoutBtn: document.getElementById('logoutBtn'),
  accountOpenBtn: document.getElementById('accountOpenBtn'),
  profileSettingsOpenBtn: document.getElementById('profileSettingsOpenBtn'),
  myProfileOpenBtn: document.getElementById('myProfileOpenBtn'),
  darkModeToggleBtn: document.getElementById('darkModeToggleBtn'),
  langSelect: document.getElementById('langSelect'),
  demoBanner: document.getElementById('demoBanner'),
  resetDemoBtn: document.getElementById('resetDemoBtn'),
  dismissDemoBtn: document.getElementById('dismissDemoBtn'),
  pendingBanner: document.getElementById('pendingBanner'),
  pendingBannerText: document.getElementById('pendingBannerText'),
  pendingInviteForm: document.getElementById('pendingInviteForm'),
  pendingInviteInput: document.getElementById('pendingInviteInput'),
  pendingInviteSubmitBtn: document.getElementById('pendingInviteSubmitBtn'),
  pendingInviteError: document.getElementById('pendingInviteError'),
  checkApprovalBtn: document.getElementById('checkApprovalBtn'),
  contestBanner: document.getElementById('contestBanner'),
  contestBannerBadge: document.getElementById('contestBannerBadge'),
  contestBannerText: document.getElementById('contestBannerText'),
  contestBannerLink: document.getElementById('contestBannerLink'),
  contestBannerCloseBtn: document.getElementById('contestBannerCloseBtn'),
  searchInput: document.getElementById('searchInput'),
  typeSelect: document.getElementById('typeSelect'),
  sizeSelect: document.getElementById('sizeSelect'),
  availabilitySelect: document.getElementById('availabilitySelect'),
  systemSelect: document.getElementById('systemSelect'),
  locationSelect: document.getElementById('locationSelect'),
  visibilityFilterWrap: document.getElementById('visibilityFilterWrap'),
  visibilitySelect: document.getElementById('visibilitySelect'),
  sortSelect: document.getElementById('sortSelect'),
  filtersSectionToggle: document.getElementById('filtersSectionToggle'),
  filtersToggleChevron: document.getElementById('filtersToggleChevron'),
  filtersActiveBadge: document.getElementById('filtersActiveBadge'),
  filtersSectionBody: document.getElementById('filtersSectionBody'),
  ownerAutocomplete: document.getElementById('ownerAutocomplete'),
  ownerFilterInput: document.getElementById('ownerFilterInput'),
  ownerFilterClearBtn: document.getElementById('ownerFilterClearBtn'),
  ownerAutocompleteList: document.getElementById('ownerAutocompleteList'),
  tagSectionToggle: document.getElementById('tagSectionToggle'),
  tagToggleChevron: document.getElementById('tagToggleChevron'),
  tagTotalCount: document.getElementById('tagTotalCount'),
  tagActiveBadge: document.getElementById('tagActiveBadge'),
  tagSectionBody: document.getElementById('tagSectionBody'),
  tagFilterSearch: document.getElementById('tagFilterSearch'),
  tagModeAnd: document.getElementById('tagModeAnd'),
  tagModeOr: document.getElementById('tagModeOr'),
  tagChips: document.getElementById('tagChips'),
  resultsSummary: document.getElementById('resultsSummary'),
  myMinisFilterBtn: document.getElementById('myMinisFilterBtn'),
  favFilterBtn: document.getElementById('favFilterBtn'),
  librariesOpenBtn: document.getElementById('librariesOpenBtn'),
  activeLibraryChip: document.getElementById('activeLibraryChip'),
  shareActiveLibraryBtn: document.getElementById('shareActiveLibraryBtn'),
  sharedLibraryBanner: document.getElementById('sharedLibraryBanner'),
  sharedLibraryTitle: document.getElementById('sharedLibraryTitle'),
  sharedLibraryMeta: document.getElementById('sharedLibraryMeta'),
  sharedLibraryDesc: document.getElementById('sharedLibraryDesc'),
  sharedLibrarySaveBtn: document.getElementById('sharedLibrarySaveBtn'),
  sharedLibraryCopyBtn: document.getElementById('sharedLibraryCopyBtn'),
  sharedLibraryCloseBtn: document.getElementById('sharedLibraryCloseBtn'),
  statsToggleBtn: document.getElementById('statsToggleBtn'),
  clearFiltersBtn: document.getElementById('clearFiltersBtn'),
  collectionStatsBar: document.getElementById('collectionStatsBar'),
  paginationBarTop: document.getElementById('paginationBarTop'),
  paginationBarBottom: document.getElementById('paginationBarBottom'),
  galleryGrid: document.getElementById('galleryGrid'),
  emptyState: document.getElementById('emptyState'),
  emptyClearBtn: document.getElementById('emptyClearBtn'),
  detailModal: document.getElementById('detailModal'),
  detailBackdropAiCredit: document.getElementById('detailBackdropAiCredit'),
  detailName: document.getElementById('detailName'),
  detailSubtitle: document.getElementById('detailSubtitle'),
  detailWinnerBadges: document.getElementById('detailWinnerBadges'),
  detailShareBtn: document.getElementById('detailShareBtn'),
  detailMessageOwnerBtn: document.getElementById('detailMessageOwnerBtn'),
  detailCloseBtn: document.getElementById('detailCloseBtn'),
  detailNavBar: document.getElementById('detailNavBar'),
  detailPrevBtn: document.getElementById('detailPrevBtn'),
  detailNextBtn: document.getElementById('detailNextBtn'),
  detailNavCounter: document.getElementById('detailNavCounter'),
  detailImg: document.getElementById('detailImg'),
  detailPrivateBadge: document.getElementById('detailPrivateBadge'),
  detailImgPrevBtn: document.getElementById('detailImgPrevBtn'),
  detailImgNextBtn: document.getElementById('detailImgNextBtn'),
  detailImgCounter: document.getElementById('detailImgCounter'),
  detailImgThumbs: document.getElementById('detailImgThumbs'),
  detailOwnerAvatarBtn: document.getElementById('detailOwnerAvatarBtn'),
  detailOwnerAvatar: document.getElementById('detailOwnerAvatar'),
  detailOwner: document.getElementById('detailOwner'),
  detailLocationRow: document.getElementById('detailLocationRow'),
  detailLocation: document.getElementById('detailLocation'),
  detailLocalGameStoreRow: document.getElementById('detailLocalGameStoreRow'),
  detailLocalGameStore: document.getElementById('detailLocalGameStore'),
  detailExchangeWrap: document.getElementById('detailExchangeWrap'),
  detailExchangeNotes: document.getElementById('detailExchangeNotes'),
  detailType: document.getElementById('detailType'),
  detailSize: document.getElementById('detailSize'),
  detailSystem: document.getElementById('detailSystem'),
  detailQuantity: document.getElementById('detailQuantity'),
  detailModelInfoRow: document.getElementById('detailModelInfoRow'),
  detailModelInfoLink: document.getElementById('detailModelInfoLink'),
  detailNotesWrap: document.getElementById('detailNotesWrap'),
  detailDeactivatedNotice: document.getElementById('detailDeactivatedNotice'),
  detailModerateBtn: document.getElementById('detailModerateBtn'),
  detailAvailBadge: document.getElementById('detailAvailBadge'),
  detailAddToBagBtn: document.getElementById('detailAddToBagBtn'),
  detailRequestBorrowBtn: document.getElementById('detailRequestBorrowBtn'),
  detailLogHandOffBtn: document.getElementById('detailLogHandOffBtn'),
  detailBorrowForm: document.getElementById('detailBorrowForm'),
  detailHandOffBorrowerWrap: document.getElementById('detailHandOffBorrowerWrap'),
  detailBorrowName: document.getElementById('detailBorrowName'),
  detailBorrowQty: document.getElementById('detailBorrowQty'),
  detailBorrowDate: document.getElementById('detailBorrowDate'),
  detailBorrowNote: document.getElementById('detailBorrowNote'),
  detailBorrowError: document.getElementById('detailBorrowError'),
  detailBorrowCancelBtn: document.getElementById('detailBorrowCancelBtn'),
  detailBorrowSubmitBtn: document.getElementById('detailBorrowSubmitBtn'),
  detailFavBtn: document.getElementById('detailFavBtn'),
  detailLibrariesBtn: document.getElementById('detailLibrariesBtn'),
  detailLibrariesList: document.getElementById('detailLibrariesList'),
  detailLibrariesPopover: document.getElementById('detailLibrariesPopover'),
  detailTags: document.getElementById('detailTags'),
  detailAuthActions: document.getElementById('detailAuthActions'),
  detailDeleteBtn: document.getElementById('detailDeleteBtn'),
  detailEditBtn: document.getElementById('detailEditBtn'),
  loginModal: document.getElementById('loginModal'),
  loginModalTitle: document.getElementById('loginModalTitle'),
  loginCloseBtn: document.getElementById('loginCloseBtn'),
  loginCancelBtn: document.getElementById('loginCancelBtn'),
  forgotBackBtn: document.getElementById('forgotBackBtn'),
  loginTabs: document.getElementById('loginTabs'),
  tabSignInBtn: document.getElementById('tabSignInBtn'),
  tabSignUpBtn: document.getElementById('tabSignUpBtn'),
  loginForm: document.getElementById('loginForm'),
  loginDemoHint: document.getElementById('loginDemoHint'),
  signUpNote: document.getElementById('signUpNote'),
  forgotNote: document.getElementById('forgotNote'),
  loginUsernameLabel: document.getElementById('loginUsernameLabel'),
  loginUsername: document.getElementById('loginUsername'),
  loginEmailWrap: document.getElementById('loginEmailWrap'),
  loginEmail: document.getElementById('loginEmail'),
  loginPasswordWrap: document.getElementById('loginPasswordWrap'),
  loginPassword: document.getElementById('loginPassword'),
  forgotPasswordBtn: document.getElementById('forgotPasswordBtn'),
  loginPasswordConfirmWrap: document.getElementById('loginPasswordConfirmWrap'),
  loginPasswordConfirm: document.getElementById('loginPasswordConfirm'),
  loginInviteCodeWrap: document.getElementById('loginInviteCodeWrap'),
  loginInviteCode: document.getElementById('loginInviteCode'),
  loginNotice: document.getElementById('loginNotice'),
  loginNoticeText: document.getElementById('loginNoticeText'),
  loginNoticeActions: document.getElementById('loginNoticeActions'),
  loginResendBtn: document.getElementById('loginResendBtn'),
  loginError: document.getElementById('loginError'),
  loginSubmitBtn: document.getElementById('loginSubmitBtn'),
  usersModal: document.getElementById('usersModal'),
  usersRefreshBtn: document.getElementById('usersRefreshBtn'),
  usersCloseBtn: document.getElementById('usersCloseBtn'),
  usersTabs: document.getElementById('usersTabs'),
  tabUsersContributors: document.getElementById('tabUsersContributors'),
  tabUsersInvites: document.getElementById('tabUsersInvites'),
  usersContributorsPanel: document.getElementById('usersContributorsPanel'),
  usersInvitesPanel: document.getElementById('usersInvitesPanel'),
  usersSearchInput: document.getElementById('usersSearchInput'),
  usersSummary: document.getElementById('usersSummary'),
  usersError: document.getElementById('usersError'),
  usersList: document.getElementById('usersList'),
  usersPagination: document.getElementById('usersPagination'),
  inviteCodesSetupNotice: document.getElementById('inviteCodesSetupNotice'),
  inviteCreateForm: document.getElementById('inviteCreateForm'),
  inviteLabelInput: document.getElementById('inviteLabelInput'),
  inviteCodeInput: document.getElementById('inviteCodeInput'),
  inviteMaxUsesInput: document.getElementById('inviteMaxUsesInput'),
  inviteExpiresDaysInput: document.getElementById('inviteExpiresDaysInput'),
  inviteCreateError: document.getElementById('inviteCreateError'),
  inviteCreateSubmitBtn: document.getElementById('inviteCreateSubmitBtn'),
  inviteCodesList: document.getElementById('inviteCodesList'),
  editorModal: document.getElementById('editorModal'),
  editorTitle: document.getElementById('editorTitle'),
  editorCloseBtn: document.getElementById('editorCloseBtn'),
  editorCancelBtn: document.getElementById('editorCancelBtn'),
  editorForm: document.getElementById('editorForm'),
  editorId: document.getElementById('editorId'),
  uploadDropzone: document.getElementById('uploadDropzone'),
  uploadPreview: document.getElementById('uploadPreview'),
  uploadPrompt: document.getElementById('uploadPrompt'),
  editorFileInput: document.getElementById('editorFileInput'),
  editorImagesStripWrap: document.getElementById('editorImagesStripWrap'),
  editorImagesCount: document.getElementById('editorImagesCount'),
  editorAddMoreImagesBtn: document.getElementById('editorAddMoreImagesBtn'),
  editorImagesStrip: document.getElementById('editorImagesStrip'),
  editorAddImageUrlBtn: document.getElementById('editorAddImageUrlBtn'),
  mobileCameraWrap: document.getElementById('mobileCameraWrap'),
  editorTakePhotoBtn: document.getElementById('editorTakePhotoBtn'),
  editorAiFillBtn: document.getElementById('editorAiFillBtn'),
  editorAiBtnSpinner: document.getElementById('editorAiBtnSpinner'),
  editorAiBtnLabel: document.getElementById('editorAiBtnLabel'),
  editorAiInfoBtn: document.getElementById('editorAiInfoBtn'),
  editorAiInfoBox: document.getElementById('editorAiInfoBox'),
  editorAiAutoToggle: document.getElementById('editorAiAutoToggle'),
  editorAiStatus: document.getElementById('editorAiStatus'),
  editorAiStatusSpinner: document.getElementById('editorAiStatusSpinner'),
  editorAiStatusText: document.getElementById('editorAiStatusText'),
  editorAiUndoBtn: document.getElementById('editorAiUndoBtn'),
  editorImageUrl: document.getElementById('editorImageUrl'),
  editorName: document.getElementById('editorName'),
  editorOwner: document.getElementById('editorOwner'),
  ownerSuggestions: document.getElementById('ownerSuggestions'),
  editorType: document.getElementById('editorType'),
  editorSize: document.getElementById('editorSize'),
  editorSystem: document.getElementById('editorSystem'),
  editorSubtitle: document.getElementById('editorSubtitle'),
  editorQuantity: document.getElementById('editorQuantity'),
  editorIsPublicWrap: document.getElementById('editorIsPublicWrap'),
  editorIsPublic: document.getElementById('editorIsPublic'),
  editorVisibilityHint: document.getElementById('editorVisibilityHint'),
  editorPendingNotice: document.getElementById('editorPendingNotice'),
  editorLendable: document.getElementById('editorLendable'),
  editorActiveTags: document.getElementById('editorActiveTags'),
  editorTagInput: document.getElementById('editorTagInput'),
  editorAddTagBtn: document.getElementById('editorAddTagBtn'),
  editorSuggestedTags: document.getElementById('editorSuggestedTags'),
  editorNotes: document.getElementById('editorNotes'),
  editorLocationOverride: document.getElementById('editorLocationOverride'),
  editorModelInfoUrl: document.getElementById('editorModelInfoUrl'),
  editorError: document.getElementById('editorError'),
  editorSaveAddAnotherBtn: document.getElementById('editorSaveAddAnotherBtn'),
  editorSubmitBtn: document.getElementById('editorSubmitBtn'),
  faqOpenBtn: document.getElementById('faqOpenBtn'),
  faqMenuBtn: document.getElementById('faqMenuBtn'),
  disclaimerMenuBtn: document.getElementById('disclaimerMenuBtn'),
  feedbackOpenBtn: document.getElementById('feedbackOpenBtn'),
  faqModal: document.getElementById('faqModal'),
  faqShareBtn: document.getElementById('faqShareBtn'),
  faqCloseBtn: document.getElementById('faqCloseBtn'),
  tabFaqGuide: document.getElementById('tabFaqGuide'),
  tabFaqDisclaimer: document.getElementById('tabFaqDisclaimer'),
  tabFaqFeedback: document.getElementById('tabFaqFeedback'),
  faqPanelGuide: document.getElementById('faqPanelGuide'),
  faqPanelDisclaimer: document.getElementById('faqPanelDisclaimer'),
  faqPanelFeedback: document.getElementById('faqPanelFeedback'),
  feedbackSetupNotice: document.getElementById('feedbackSetupNotice'),
  feedbackAuthGate: document.getElementById('feedbackAuthGate'),
  feedbackAuthGateText: document.getElementById('feedbackAuthGateText'),
  feedbackSignInBtn: document.getElementById('feedbackSignInBtn'),
  feedbackForm: document.getElementById('feedbackForm'),
  feedbackCategory: document.getElementById('feedbackCategory'),
  feedbackTitleInput: document.getElementById('feedbackTitleInput'),
  feedbackDescInput: document.getElementById('feedbackDescInput'),
  feedbackImageGroup: document.getElementById('feedbackImageGroup'),
  feedbackDropzone: document.getElementById('feedbackDropzone'),
  feedbackFileInput: document.getElementById('feedbackFileInput'),
  feedbackImagePreview: document.getElementById('feedbackImagePreview'),
  feedbackUploadPrompt: document.getElementById('feedbackUploadPrompt'),
  feedbackImageActions: document.getElementById('feedbackImageActions'),
  feedbackImageName: document.getElementById('feedbackImageName'),
  feedbackRemoveImageBtn: document.getElementById('feedbackRemoveImageBtn'),
  feedbackError: document.getElementById('feedbackError'),
  feedbackSuccess: document.getElementById('feedbackSuccess'),
  feedbackSubmitBtn: document.getElementById('feedbackSubmitBtn'),
  feedbackAdminSection: document.getElementById('feedbackAdminSection'),
  feedbackRefreshBtn: document.getElementById('feedbackRefreshBtn'),
  feedbackAdminList: document.getElementById('feedbackAdminList'),
  cameraModal: document.getElementById('cameraModal'),
  cameraCloseBtn: document.getElementById('cameraCloseBtn'),
  cameraCancelBtn: document.getElementById('cameraCancelBtn'),
  cameraFlipBtn: document.getElementById('cameraFlipBtn'),
  cameraCaptureBtn: document.getElementById('cameraCaptureBtn'),
  cameraVideo: document.getElementById('cameraVideo'),
  cameraError: document.getElementById('cameraError'),
  borrowBagSubtitle: document.getElementById('borrowBagSubtitle'),
  borrowBagClearBtn: document.getElementById('borrowBagClearBtn'),
  borrowBagEmpty: document.getElementById('borrowBagEmpty'),
  borrowBagGroups: document.getElementById('borrowBagGroups'),
  borrowBagForm: document.getElementById('borrowBagForm'),
  borrowBagDate: document.getElementById('borrowBagDate'),
  borrowBagNote: document.getElementById('borrowBagNote'),
  borrowBagSummaryHint: document.getElementById('borrowBagSummaryHint'),
  borrowBagError: document.getElementById('borrowBagError'),
  borrowBagSubmitBtn: document.getElementById('borrowBagSubmitBtn'),
  loansModal: document.getElementById('loansModal'),
  loansShareBtn: document.getElementById('loansShareBtn'),
  loansRefreshBtn: document.getElementById('loansRefreshBtn'),
  loansCloseBtn: document.getElementById('loansCloseBtn'),
  loansSetupNotice: document.getElementById('loansSetupNotice'),
  tabLoansIncoming: document.getElementById('tabLoansIncoming'),
  tabLoansLent: document.getElementById('tabLoansLent'),
  tabLoansMine: document.getElementById('tabLoansMine'),
  tabLoansHistory: document.getElementById('tabLoansHistory'),
  tabLoansBag: document.getElementById('tabLoansBag'),
  loansError: document.getElementById('loansError'),
  loansList: document.getElementById('loansList'),
  loansHistoryPagination: document.getElementById('loansHistoryPagination'),
  loansBagPanel: document.getElementById('loansBagPanel'),
  accountModal: document.getElementById('accountModal'),
  accountSubtitle: document.getElementById('accountSubtitle'),
  accountPendingInfo: document.getElementById('accountPendingInfo'),
  accountCloseBtn: document.getElementById('accountCloseBtn'),
  profileSettingsModal: document.getElementById('profileSettingsModal'),
  profileSettingsSubtitle: document.getElementById('profileSettingsSubtitle'),
  profileSettingsCloseBtn: document.getElementById('profileSettingsCloseBtn'),
  accountUsernameForm: document.getElementById('accountUsernameForm'),
  accountUsernameInput: document.getElementById('accountUsernameInput'),
  accountUsernameSymbolSection: document.getElementById('accountUsernameSymbolSection'),
  accountUsernameSymbolPreview: document.getElementById('accountUsernameSymbolPreview'),
  accountShowUsernameSymbol: document.getElementById('accountShowUsernameSymbol'),
  accountUsernameSymbolPickerWrap: document.getElementById('accountUsernameSymbolPickerWrap'),
  accountUsernameSymbolPicker: document.getElementById('accountUsernameSymbolPicker'),
  accountUsernameSymbolEmptyHint: document.getElementById('accountUsernameSymbolEmptyHint'),
  accountUsernameError: document.getElementById('accountUsernameError'),
  accountUsernameSubmitBtn: document.getElementById('accountUsernameSubmitBtn'),
  accountEmailForm: document.getElementById('accountEmailForm'),
  accountEmailStatus: document.getElementById('accountEmailStatus'),
  accountEmailInput: document.getElementById('accountEmailInput'),
  accountEmailHint: document.getElementById('accountEmailHint'),
  accountEmailPendingBox: document.getElementById('accountEmailPendingBox'),
  accountEmailPendingText: document.getElementById('accountEmailPendingText'),
  accountEmailResendBtn: document.getElementById('accountEmailResendBtn'),
  accountEmailError: document.getElementById('accountEmailError'),
  accountEmailSubmitBtn: document.getElementById('accountEmailSubmitBtn'),
  accountNotificationsForm: document.getElementById('accountNotificationsForm'),
  accountNotificationsHint: document.getElementById('accountNotificationsHint'),
  notifyBorrowRequests: document.getElementById('notifyBorrowRequests'),
  notifyAdminApprovalsWrap: document.getElementById('notifyAdminApprovalsWrap'),
  notifyAdminApprovals: document.getElementById('notifyAdminApprovals'),
  accountNotificationsError: document.getElementById('accountNotificationsError'),
  accountNotificationsSubmitBtn: document.getElementById('accountNotificationsSubmitBtn'),
  accountPasswordForm: document.getElementById('accountPasswordForm'),
  accountProfileForm: document.getElementById('accountProfileForm'),
  accountLocationSearchInput: document.getElementById('accountLocationSearchInput'),
  accountLocationSearchStatus: document.getElementById('accountLocationSearchStatus'),
  accountLocationResults: document.getElementById('accountLocationResults'),
  accountSelectedLocationBox: document.getElementById('accountSelectedLocationBox'),
  accountSelectedLocationText: document.getElementById('accountSelectedLocationText'),
  accountSelectedLocationBadge: document.getElementById('accountSelectedLocationBadge'),
  accountLocationClearBtn: document.getElementById('accountLocationClearBtn'),
  accountLocalGameStoreInput: document.getElementById('accountLocalGameStoreInput'),
  localGameStoreSuggestions: document.getElementById('localGameStoreSuggestions'),
  accountPickupHubsInput: document.getElementById('accountPickupHubsInput'),
  accountExchangeGroup: document.getElementById('accountExchangeGroup'),
  accountExchangeNotesInput: document.getElementById('accountExchangeNotesInput'),
  locationOverrideSuggestions: document.getElementById('locationOverrideSuggestions'),
  accountBioInput: document.getElementById('accountBioInput'),
  accountSpecialtiesGroup: document.getElementById('accountSpecialtiesGroup'),
  accountFavSystemsGroup: document.getElementById('accountFavSystemsGroup'),
  accountProfileError: document.getElementById('accountProfileError'),
  accountProfileSubmitBtn: document.getElementById('accountProfileSubmitBtn'),
  accountDecorationsForm: document.getElementById('accountDecorationsForm'),
  accountAvatarPreview: document.getElementById('accountAvatarPreview'),
  accountAvatarFileInput: document.getElementById('accountAvatarFileInput'),
  accountAvatarUploadBtn: document.getElementById('accountAvatarUploadBtn'),
  accountAvatarRemoveBtn: document.getElementById('accountAvatarRemoveBtn'),
  accountAvatarCustomHint: document.getElementById('accountAvatarCustomHint'),
  accountAvatarMiniSelect: document.getElementById('accountAvatarMiniSelect'),
  accountAvatarFrameSelect: document.getElementById('accountAvatarFrameSelect'),
  accountBackdropSelect: document.getElementById('accountBackdropSelect'),
  accountThemeSelect: document.getElementById('accountThemeSelect'),
  accountTitleSelect: document.getElementById('accountTitleSelect'),
  accountFeaturedBadgeSelect: document.getElementById('accountFeaturedBadgeSelect'),
  accountFeaturedMinisGroup: document.getElementById('accountFeaturedMinisGroup'),
  accountShowDecorationsOnCards: document.getElementById('accountShowDecorationsOnCards'),
  accountDecorationsError: document.getElementById('accountDecorationsError'),
  accountDecorationsSubmitBtn: document.getElementById('accountDecorationsSubmitBtn'),
  compendiumView: document.getElementById('compendiumView'),
  profilePage: document.getElementById('profilePage'),
  profileBackBtn: document.getElementById('profileBackBtn'),
  profilePrivateNotice: document.getElementById('profilePrivateNotice'),
  profilePendingNotice: document.getElementById('profilePendingNotice'),
  profileEditBtn: document.getElementById('profileEditBtn'),
  profileMessageBtn: document.getElementById('profileMessageBtn'),
  profileAvatarWrap: document.getElementById('profileAvatarWrap'),
  profilePageTitle: document.getElementById('profilePageTitle'),
  profileFollowBtn: document.getElementById('profileFollowBtn'),
  profileTitleFlair: document.getElementById('profileTitleFlair'),
  profileFeaturedBadgeWrap: document.getElementById('profileFeaturedBadgeWrap'),
  profilePageSubtitle: document.getElementById('profilePageSubtitle'),
  profileShareBtn: document.getElementById('profileShareBtn'),
  profileHeroCard: document.getElementById('profileHeroCard'),
  profileBackdropAiCredit: document.getElementById('profileBackdropAiCredit'),
  profileLocationBox: document.getElementById('profileLocationBox'),
  profileBioBox: document.getElementById('profileBioBox'),
  profileBadgesWrap: document.getElementById('profileBadgesWrap'),
  profileSpecialtiesWrap: document.getElementById('profileSpecialtiesWrap'),
  profileSystemsWrap: document.getElementById('profileSystemsWrap'),
  profileLibrariesWrap: document.getElementById('profileLibrariesWrap'),
  profileShowcaseSection: document.getElementById('profileShowcaseSection'),
  profileShowcaseGrid: document.getElementById('profileShowcaseGrid'),
  profileStatsGrid: document.getElementById('profileStatsGrid'),
  profileMinisGrid: document.getElementById('profileMinisGrid'),
  profileFilterOwnerBtn: document.getElementById('profileFilterOwnerBtn'),
  lfgModal: document.getElementById('lfgModal'),
  lfgShareBtn: document.getElementById('lfgShareBtn'),
  lfgRefreshBtn: document.getElementById('lfgRefreshBtn'),
  lfgCloseBtn: document.getElementById('lfgCloseBtn'),
  lfgSetupNotice: document.getElementById('lfgSetupNotice'),
  lfgPostToggleBtn: document.getElementById('lfgPostToggleBtn'),
  lfgCreateForm: document.getElementById('lfgCreateForm'),
  lfgTitleInput: document.getElementById('lfgTitleInput'),
  lfgSystemInput: document.getElementById('lfgSystemInput'),
  lfgFormatSelect: document.getElementById('lfgFormatSelect'),
  lfgModeSelect: document.getElementById('lfgModeSelect'),
  lfgScheduleInput: document.getElementById('lfgScheduleInput'),
  lfgLocationInput: document.getElementById('lfgLocationInput'),
  lfgSeatsInput: document.getElementById('lfgSeatsInput'),
  lfgBeginnerCheck: document.getElementById('lfgBeginnerCheck'),
  lfgDescInput: document.getElementById('lfgDescInput'),
  lfgFormError: document.getElementById('lfgFormError'),
  lfgCreateSubmitBtn: document.getElementById('lfgCreateSubmitBtn'),
  lfgFilterSystem: document.getElementById('lfgFilterSystem'),
  lfgFilterMode: document.getElementById('lfgFilterMode'),
  lfgFilterOpenOnly: document.getElementById('lfgFilterOpenOnly'),
  lfgFilterBeginner: document.getElementById('lfgFilterBeginner'),
  lfgError: document.getElementById('lfgError'),
  lfgList: document.getElementById('lfgList'),
  contestsModal: document.getElementById('contestsModal'),
  contestsShareBtn: document.getElementById('contestsShareBtn'),
  contestsRefreshBtn: document.getElementById('contestsRefreshBtn'),
  contestsCloseBtn: document.getElementById('contestsCloseBtn'),
  contestsSetupNotice: document.getElementById('contestsSetupNotice'),
  contestsActiveNotice: document.getElementById('contestsActiveNotice'),
  contestsNewToggleBtn: document.getElementById('contestsNewToggleBtn'),
  contestsCreateForm: document.getElementById('contestsCreateForm'),
  contestsTitleInput: document.getElementById('contestsTitleInput'),
  contestsThemeInput: document.getElementById('contestsThemeInput'),
  contestsSubmissionDaysInput: document.getElementById('contestsSubmissionDaysInput'),
  contestsVotingDaysInput: document.getElementById('contestsVotingDaysInput'),
  contestsWinnerDaysInput: document.getElementById('contestsWinnerDaysInput'),
  contestsBadgePicker: document.getElementById('contestsBadgePicker'),
  contestsBadgeLabelInput: document.getElementById('contestsBadgeLabelInput'),
  contestsBadgeTooltipInput: document.getElementById('contestsBadgeTooltipInput'),
  contestsBadgePreview: document.getElementById('contestsBadgePreview'),
  contestsDescInput: document.getElementById('contestsDescInput'),
  contestsBannerPreviewStages: document.getElementById('contestsBannerPreviewStages'),
  contestsBannerPreviewBar: document.getElementById('contestsBannerPreviewBar'),
  contestsBannerPreviewBadge: document.getElementById('contestsBannerPreviewBadge'),
  contestsBannerPreviewText: document.getElementById('contestsBannerPreviewText'),
  contestsBannerPreviewCta: document.getElementById('contestsBannerPreviewCta'),
  contestsFormError: document.getElementById('contestsFormError'),
  contestsCreateSubmitBtn: document.getElementById('contestsCreateSubmitBtn'),
  contestsError: document.getElementById('contestsError'),
  contestsList: document.getElementById('contestsList'),
  forumPage: document.getElementById('forumPage'),
  forumShareBtn: document.getElementById('forumShareBtn'),
  forumRefreshBtn: document.getElementById('forumRefreshBtn'),
  forumCloseBtn: document.getElementById('forumCloseBtn'),
  forumSetupNotice: document.getElementById('forumSetupNotice'),
  forumPendingNotice: document.getElementById('forumPendingNotice'),
  forumFilterCategory: document.getElementById('forumFilterCategory'),
  forumSearchInput: document.getElementById('forumSearchInput'),
  forumNewToggleBtn: document.getElementById('forumNewToggleBtn'),
  forumCreateForm: document.getElementById('forumCreateForm'),
  forumCategoryInput: document.getElementById('forumCategoryInput'),
  forumTitleInput: document.getElementById('forumTitleInput'),
  forumMiniSelect: document.getElementById('forumMiniSelect'),
  forumBodyInput: document.getElementById('forumBodyInput'),
  forumFormError: document.getElementById('forumFormError'),
  forumCreateSubmitBtn: document.getElementById('forumCreateSubmitBtn'),
  forumError: document.getElementById('forumError'),
  forumList: document.getElementById('forumList'),
  messagesModal: document.getElementById('messagesModal'),
  messagesShareBtn: document.getElementById('messagesShareBtn'),
  messagesRefreshBtn: document.getElementById('messagesRefreshBtn'),
  messagesCloseBtn: document.getElementById('messagesCloseBtn'),
  messagesSetupNotice: document.getElementById('messagesSetupNotice'),
  messagesRecipientSelect: document.getElementById('messagesRecipientSelect'),
  messagesStartBtn: document.getElementById('messagesStartBtn'),
  messagesError: document.getElementById('messagesError'),
  messagesConvList: document.getElementById('messagesConvList'),
  messagesThreadTitle: document.getElementById('messagesThreadTitle'),
  messagesThread: document.getElementById('messagesThread'),
  messagesComposer: document.getElementById('messagesComposer'),
  messagesInput: document.getElementById('messagesInput'),
  messagesSendBtn: document.getElementById('messagesSendBtn'),
  accountNewPassword: document.getElementById('accountNewPassword'),
  accountConfirmPassword: document.getElementById('accountConfirmPassword'),
  accountPasswordError: document.getElementById('accountPasswordError'),
  accountPasswordSubmitBtn: document.getElementById('accountPasswordSubmitBtn'),
  recoveryModal: document.getElementById('recoveryModal'),
  recoveryCloseBtn: document.getElementById('recoveryCloseBtn'),
  recoveryCancelBtn: document.getElementById('recoveryCancelBtn'),
  recoveryForm: document.getElementById('recoveryForm'),
  recoveryNewPassword: document.getElementById('recoveryNewPassword'),
  recoveryConfirmPassword: document.getElementById('recoveryConfirmPassword'),
  recoveryError: document.getElementById('recoveryError'),
  recoverySubmitBtn: document.getElementById('recoverySubmitBtn'),
  imageLightbox: document.getElementById('imageLightbox'),
  lightboxImg: document.getElementById('lightboxImg'),
  lightboxCaption: document.getElementById('lightboxCaption'),
  lightboxCloseBtn: document.getElementById('lightboxCloseBtn'),
  lightboxPrevBtn: document.getElementById('lightboxPrevBtn'),
  lightboxNextBtn: document.getElementById('lightboxNextBtn'),
  confirmModal: document.getElementById('confirmModal'),
  confirmTitle: document.getElementById('confirmTitle'),
  confirmMessage: document.getElementById('confirmMessage'),
  confirmCloseBtn: document.getElementById('confirmCloseBtn'),
  confirmCancelBtn: document.getElementById('confirmCancelBtn'),
  confirmOkBtn: document.getElementById('confirmOkBtn'),
  librariesModal: document.getElementById('librariesModal'),
  librariesCloseBtn: document.getElementById('librariesCloseBtn'),
  librariesSyncNote: document.getElementById('librariesSyncNote'),
  libraryCreateForm: document.getElementById('libraryCreateForm'),
  libraryNameInput: document.getElementById('libraryNameInput'),
  libraryDescInput: document.getElementById('libraryDescInput'),
  libraryFormError: document.getElementById('libraryFormError'),
  libraryCreateSubmitBtn: document.getElementById('libraryCreateSubmitBtn'),
  librariesList: document.getElementById('librariesList'),
  toastContainer: document.getElementById('toastContainer'),
};

export function syncContestBadgeOverrides() {
  setContestBadgeOverrides([
    ...(Array.isArray(state.contests) ? state.contests : []),
    ...(Array.isArray(state.winningMiniatures) ? state.winningMiniatures : []),
  ]);
}

export function showToast(message, isError = false) {
  const toast = document.createElement('div');
  toast.className = isError ? 'toast toast-error' : 'toast';
  toast.textContent = message;
  els.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 3600);
}

export function isEditableTarget(target) {
  if (!(target instanceof HTMLElement)) return false;
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"]'));
}

export function syncModalUrl(route, mode = 'replace') {
  if (typeof window === 'undefined' || !window.history) return;
  const nextSearch = buildModalSearch(window.location.search, route);
  const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (nextUrl === currentUrl) return;

  if (mode === 'push') {
    window.history.pushState({ modalRoute: route }, '', nextUrl);
  } else {
    window.history.replaceState({ modalRoute: route }, '', nextUrl);
  }
}

export function syncFilterUrl(filters, page = 1, mode = 'replace') {
  if (typeof window === 'undefined' || !window.history) return;
  const nextSearch = buildFilterSearch(window.location.search, filters, page);
  const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`;
  const currentUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (nextUrl === currentUrl) return;

  if (mode === 'push') {
    window.history.pushState(window.history.state, '', nextUrl);
  } else {
    window.history.replaceState(window.history.state, '', nextUrl);
  }
}

export async function copyTextToClipboard(url, toastMessage) {
  let copied = false;

  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(url);
      copied = true;
    } catch {
      copied = false;
    }
  }

  if (!copied) {
    const textarea = document.createElement('textarea');
    textarea.value = url;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    document.body.appendChild(textarea);
    textarea.select();
    try {
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    } finally {
      textarea.remove();
    }
  }

  if (!copied) {
    window.prompt(t('share.copyPrompt'), url);
    return false;
  }

  showToast(toastMessage);
  return true;
}

export async function copyShareUrl(route, label) {
  const url = buildShareUrl(window.location.origin, window.location.pathname, route);
  return copyTextToClipboard(url, t('share.copied', { label }));
}

export function clearSharedLibraryUrl() {
  if (typeof window === 'undefined' || !window.history || !window.location) return;
  const params = new URLSearchParams(window.location.search);
  let changed = false;
  for (const key of ['sharedLib', 'libName', 'libDesc', 'libItems']) {
    if (params.has(key)) {
      params.delete(key);
      changed = true;
    }
  }
  if (!changed) return;
  const search = params.toString();
  const nextUrl = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`;
  window.history.replaceState(window.history.state, '', nextUrl);
}

export function cleanAuthCallbackUrl() {
  if (typeof window === 'undefined' || !window.history || !window.location) return;
  const params = new URLSearchParams(window.location.search);
  let changed = false;
  for (const key of ['auth', 'code', 'message', 'error', 'error_code', 'error_description']) {
    if (params.has(key)) {
      params.delete(key);
      changed = true;
    }
  }

  const rawHash = window.location.hash || '';
  const hasAuthHash =
    rawHash.includes('access_token=') ||
    rawHash.includes('refresh_token=') ||
    rawHash.includes('type=') ||
    rawHash.includes('message=') ||
    rawHash.includes('error=');
  const nextHash = hasAuthHash ? '' : rawHash;
  if (hasAuthHash) changed = true;

  if (!changed) return;
  const search = params.toString();
  const nextUrl = `${window.location.pathname}${search ? `?${search}` : ''}${nextHash}`;
  window.history.replaceState(window.history.state, '', nextUrl);
}

export function clearInviteCodeUrl() {
  if (typeof window === 'undefined' || !window.history || !window.location) return;
  const params = new URLSearchParams(window.location.search);
  if (!params.has('invite')) return;
  params.delete('invite');
  const search = params.toString();
  const nextUrl = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`;
  window.history.replaceState(window.history.state, '', nextUrl);
}

export function rememberMiniatures(items) {
  if (!(state.miniaturesById instanceof Map)) {
    state.miniaturesById = new Map();
  }
  for (const m of Array.isArray(items) ? items : []) {
    if (m && m.id) {
      state.miniaturesById.set(m.id, m);
    }
  }
}

export function findMiniatureById(id) {
  const cleanId = String(id ?? '').trim();
  if (!cleanId) return null;
  if (state.miniaturesById instanceof Map && state.miniaturesById.has(cleanId)) {
    return state.miniaturesById.get(cleanId);
  }
  return state.miniatures.find((m) => m && m.id === cleanId) || null;
}

export async function ensureMiniaturesByIdsLoaded(ids) {
  if (!state.serverSearchActive || typeof store.searchMiniatures !== 'function') {
    return 0;
  }
  const missing = Array.from(
    new Set(
      (Array.isArray(ids) ? ids : [])
        .map((id) => String(id ?? '').trim())
        .filter((id) => id && !state.miniaturesById?.has(id))
    )
  );
  if (missing.length === 0) return 0;

  let added = 0;
  const CHUNK = 500;
  for (let i = 0; i < missing.length; i += CHUNK) {
    const chunk = missing.slice(i, i + CHUNK);
    try {
      const res = await store.searchMiniatures({
        ids: chunk,
        page: 1,
        pageSize: chunk.length,
      });
      if (res && !res.fallback && Array.isArray(res.items)) {
        for (const item of res.items) {
          if (item && item.id && !state.miniaturesById?.has(item.id)) {
            added += 1;
          }
        }
        rememberMiniatures(res.items);
      }
    } catch {
      // Non-fatal hydration error
    }
  }
  return added;
}

export async function ensureOwnerMiniaturesLoaded(ownerName) {
  const clean = String(ownerName ?? '').trim();
  if (!clean) return [];
  const ownerKey = clean.toLowerCase();

  if (!state.serverSearchActive || typeof store.searchMiniatures !== 'function') {
    return Array.from(getMiniaturesMap().values()).filter(
      (m) =>
        m &&
        String(m.owner ?? '')
          .trim()
          .toLowerCase() === ownerKey
    );
  }

  let page = 1;
  let totalPages = 1;
  try {
    while (page <= totalPages && page <= 10) {
      const res = await store.searchMiniatures({
        owners: [clean],
        page,
        pageSize: 500,
      });
      if (!res || res.fallback || !Array.isArray(res.items)) break;
      rememberMiniatures(res.items);
      totalPages = Math.max(1, Number(res.totalPages) || 1);
      page += 1;
    }
  } catch {
    // Non-fatal hydration error
  }

  return Array.from(getMiniaturesMap().values()).filter(
    (m) =>
      m &&
      String(m.owner ?? '')
        .trim()
        .toLowerCase() === ownerKey
  );
}

export function getMiniaturesMap() {
  const map = new Map();
  if (state.miniaturesById instanceof Map) {
    for (const [id, m] of state.miniaturesById.entries()) {
      map.set(id, m);
    }
  }
  for (const m of state.miniatures) {
    if (m && m.id) map.set(m.id, m);
  }
  return map;
}

export function populateSelectOptions(selectEl, values, placeholder, getLabel = (v) => v) {
  const prevValue = selectEl.value;
  selectEl.replaceChildren();
  const defaultOpt = document.createElement('option');
  defaultOpt.value = '';
  defaultOpt.textContent = placeholder;
  selectEl.appendChild(defaultOpt);

  for (const val of values) {
    const opt = document.createElement('option');
    opt.value = val;
    opt.textContent = getLabel(val);
    selectEl.appendChild(opt);
  }
  selectEl.value = prevValue;
}
