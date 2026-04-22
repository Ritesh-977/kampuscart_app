import React, { useState, useCallback, useContext, useMemo } from 'react';
import {
  View, Text, FlatList, StyleSheet, TouchableOpacity,
  TextInput, ActivityIndicator, RefreshControl, Platform, StatusBar,
  Modal, ScrollView, Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import API from '../api/axios';
import { AuthContext } from '../context/AuthContext';
import { useThemeStyles } from '../hooks/useThemeStyles';

// ─── Constants ────────────────────────────────────────────────────────────────

const CATEGORY_COLORS = {
  'Technical':   '#6366f1',
  'Cultural':    '#f472b6',
  'Sports':      '#38bdf8',
  'Social':      '#34d399',
  'Academic':    '#fbbf24',
  'Arts':        '#fb923c',
  'Music':       '#a78bfa',
  'Default':     '#94a3b8',
};

const CATEGORY_ICONS = {
  'Technical':   'code-slash-outline',
  'Cultural':    'color-palette-outline',
  'Sports':      'trophy-outline',
  'Social':      'heart-outline',
  'Academic':    'school-outline',
  'Arts':        'brush-outline',
  'Music':       'musical-notes-outline',
  'Default':     'people-outline',
};

const getCategoryColor = (cat) => CATEGORY_COLORS[cat] || CATEGORY_COLORS.Default;
const getCategoryIcon  = (cat) => CATEGORY_ICONS[cat]  || CATEGORY_ICONS.Default;

// ─── Skeleton Card ────────────────────────────────────────────────────────────

const SkeletonCard = ({ colors }) => (
  <View style={[skeletonStyles.card, { backgroundColor: colors.card, borderColor: colors.cardAccent }]}>
    <View style={[skeletonStyles.iconBox, { backgroundColor: colors.cardAccent }]} />
    <View style={skeletonStyles.body}>
      <View style={[skeletonStyles.line, { width: '55%', backgroundColor: colors.cardAccent }]} />
      <View style={[skeletonStyles.line, { width: '80%', backgroundColor: colors.cardAccent, marginTop: 8 }]} />
      <View style={[skeletonStyles.line, { width: '40%', backgroundColor: colors.cardAccent, marginTop: 6 }]} />
    </View>
  </View>
);

const skeletonStyles = StyleSheet.create({
  card:    { flexDirection: 'row', borderRadius: 16, borderWidth: 1, padding: 16, marginBottom: 12, alignItems: 'center' },
  iconBox: { width: 52, height: 52, borderRadius: 16, marginRight: 14 },
  body:    { flex: 1 },
  line:    { height: 12, borderRadius: 6 },
});

// ─── Club Card ────────────────────────────────────────────────────────────────

const ClubCard = ({ item, onPress, isJoined, onToggleJoin, joinLoading, colors, styles }) => {
  const color = getCategoryColor(item.category);
  const icon  = getCategoryIcon(item.category);

  return (
    <TouchableOpacity
      activeOpacity={0.82}
      onPress={onPress}
      style={[styles.card, { borderColor: color + '30' }]}
    >
      {/* Left accent bar */}
      <View style={[styles.accentBar, { backgroundColor: color }]} />

      {/* Icon */}
      <View style={[styles.iconWrap, { backgroundColor: color + '1A', borderColor: color + '40' }]}>
        <Ionicons name={icon} size={24} color={color} />
      </View>

      {/* Info */}
      <View style={styles.cardBody}>
        <View style={styles.cardTopRow}>
          <Text style={styles.clubName} numberOfLines={1}>{item.name}</Text>
          {item.isVerified && (
            <Ionicons name="checkmark-circle" size={15} color={color} style={{ marginLeft: 4 }} />
          )}
        </View>

        <Text style={styles.clubDesc} numberOfLines={2}>{item.description}</Text>

        <View style={styles.cardMeta}>
          <View style={styles.metaChip}>
            <Ionicons name="people-outline" size={12} color={colors.textTertiary} />
            <Text style={styles.metaText}>{item.memberCount ?? 0} members</Text>
          </View>
          <View style={[styles.categoryChip, { backgroundColor: color + '18', borderColor: color + '40' }]}>
            <Text style={[styles.categoryText, { color }]}>{item.category || 'General'}</Text>
          </View>
        </View>
      </View>

      {/* Join / Leave button */}
      <TouchableOpacity
        onPress={onToggleJoin}
        disabled={joinLoading}
        style={[
          styles.joinBtn,
          isJoined
            ? { backgroundColor: color + '18', borderColor: color + '50' }
            : { backgroundColor: color, borderColor: color },
        ]}
      >
        {joinLoading
          ? <ActivityIndicator size="small" color={isJoined ? color : '#fff'} />
          : <Text style={[styles.joinBtnText, { color: isJoined ? color : '#fff' }]}>
              {isJoined ? 'Joined' : 'Join'}
            </Text>
        }
      </TouchableOpacity>
    </TouchableOpacity>
  );
};

// ─── Main Screen ──────────────────────────────────────────────────────────────

const CATEGORIES = ['Technical', 'Cultural', 'Sports', 'Social', 'Academic', 'Arts', 'Music'];

const ClubsCommunityScreen = ({ navigation }) => {
  const { styles, colors } = useThemeStyles(createStyles);
  const { currentUser, isGuest } = useContext(AuthContext);

  const [clubs, setClubs]           = useState([]);
  const [joinedIds, setJoinedIds]   = useState(new Set());
  const [loading, setLoading]       = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError]           = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab]   = useState('all');
  const [joinLoading, setJoinLoading] = useState(null);

  // ── Create club sheet state ────────────────────────────────────────────────
  const [createVisible, setCreateVisible] = useState(false);
  const [createName, setCreateName]       = useState('');
  const [createDesc, setCreateDesc]       = useState('');
  const [createCategory, setCreateCategory] = useState('Technical');
  const [createLoading, setCreateLoading] = useState(false);

  const college = currentUser?.college || '';

  // ── Fetch ──────────────────────────────────────────────────────────────────
  const fetchClubs = async () => {
    setError(null);
    try {
      const [clubsRes, joinedRes] = await Promise.all([
        API.get(`/clubs?college=${encodeURIComponent(college)}`),
        isGuest ? Promise.resolve({ data: [] }) : API.get('/clubs/my-clubs'),
      ]);
      setClubs(clubsRes.data || []);
      setJoinedIds(new Set((joinedRes.data || []).map(c => c._id)));
    } catch (err) {
      setError('Could not load clubs. Please check your connection.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(useCallback(() => { fetchClubs(); }, [college]));

  const onRefresh = () => { setRefreshing(true); fetchClubs(); };

  // ── Create club ────────────────────────────────────────────────────────────
  const handleCreate = async () => {
    if (!createName.trim()) {
      Alert.alert('Required', 'Please enter a club name.');
      return;
    }
    setCreateLoading(true);
    try {
      const res = await API.post('/clubs', {
        name:        createName.trim(),
        description: createDesc.trim(),
        category:    createCategory,
      });
      const newClub = res.data;
      setClubs(prev => [newClub, ...prev]);
      setJoinedIds(prev => new Set([...prev, newClub._id]));
      setCreateVisible(false);
      setCreateName('');
      setCreateDesc('');
      setCreateCategory('Technical');
    } catch (err) {
      Alert.alert('Error', err.response?.data?.message || 'Could not create club.');
    } finally {
      setCreateLoading(false);
    }
  };

  const openCreate = () => {
    if (isGuest) { Alert.alert('Login Required', 'Sign in to create a club.'); return; }
    setCreateVisible(true);
  };

  // ── Join / Leave ───────────────────────────────────────────────────────────
  const handleToggleJoin = async (clubId) => {
    if (isGuest) {
      navigation.navigate('Login');
      return;
    }
    setJoinLoading(clubId);
    const wasJoined = joinedIds.has(clubId);
    // Optimistic update
    setJoinedIds(prev => {
      const next = new Set(prev);
      wasJoined ? next.delete(clubId) : next.add(clubId);
      return next;
    });
    setClubs(prev => prev.map(c =>
      c._id === clubId
        ? { ...c, memberCount: (c.memberCount ?? 0) + (wasJoined ? -1 : 1) }
        : c
    ));
    try {
      await API.post(`/clubs/${clubId}/${wasJoined ? 'leave' : 'join'}`);
    } catch {
      // Revert on failure
      setJoinedIds(prev => {
        const next = new Set(prev);
        wasJoined ? next.add(clubId) : next.delete(clubId);
        return next;
      });
      setClubs(prev => prev.map(c =>
        c._id === clubId
          ? { ...c, memberCount: (c.memberCount ?? 0) + (wasJoined ? 1 : -1) }
          : c
      ));
    } finally {
      setJoinLoading(null);
    }
  };

  // ── Filtered list ──────────────────────────────────────────────────────────
  const displayedClubs = useMemo(() => {
    let list = activeTab === 'mine'
      ? clubs.filter(c => joinedIds.has(c._id))
      : clubs;

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(c =>
        c.name.toLowerCase().includes(q) ||
        (c.category || '').toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [clubs, joinedIds, activeTab, searchQuery]);

  // ── Render club card ───────────────────────────────────────────────────────
  const renderClub = useCallback(({ item }) => (
    <ClubCard
      item={item}
      isJoined={joinedIds.has(item._id)}
      joinLoading={joinLoading === item._id}
      onPress={() => {
        console.log('[ClubsCommunityScreen] Navigate to ClubDetail:', item._id);
        // navigation.navigate('ClubDetail', { club: item });
      }}
      onToggleJoin={() => handleToggleJoin(item._id)}
      colors={colors}
      styles={styles}
    />
  ), [joinedIds, joinLoading, colors, styles]);

  // ── Empty states ───────────────────────────────────────────────────────────
  const renderEmpty = () => {
    if (loading) return null;

    if (error) {
      return (
        <View style={styles.emptyBox}>
          <Ionicons name="cloud-offline-outline" size={64} color={colors.textTertiary} />
          <Text style={styles.emptyTitle}>Something went wrong</Text>
          <Text style={styles.emptySub}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => { setLoading(true); fetchClubs(); }}>
            <Ionicons name="refresh-outline" size={16} color={colors.textOnPrimary || '#fff'} />
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (activeTab === 'mine') {
      return (
        <View style={styles.emptyBox}>
          <Ionicons name="people-outline" size={64} color={colors.textTertiary} />
          <Text style={styles.emptyTitle}>No clubs joined yet</Text>
          <Text style={styles.emptySub}>Explore clubs on your campus and join the ones that interest you.</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={() => setActiveTab('all')}>
            <Text style={styles.retryBtnText}>Browse All Clubs</Text>
          </TouchableOpacity>
        </View>
      );
    }

    if (searchQuery.trim()) {
      return (
        <View style={styles.emptyBox}>
          <Ionicons name="search-outline" size={64} color={colors.textTertiary} />
          <Text style={styles.emptyTitle}>No clubs found</Text>
          <Text style={styles.emptySub}>No results for "{searchQuery.trim()}". Try a different name or category.</Text>
          <TouchableOpacity style={styles.clearSearchBtn} onPress={() => setSearchQuery('')}>
            <Text style={styles.clearSearchText}>Clear Search</Text>
          </TouchableOpacity>
        </View>
      );
    }

    return (
      <View style={styles.emptyBox}>
        <Ionicons name="globe-outline" size={64} color={colors.textTertiary} />
        <Text style={styles.emptyTitle}>No clubs yet</Text>
        <Text style={styles.emptySub}>Be the first to start a club on your campus!</Text>
      </View>
    );
  };

  // ── Loading skeletons ──────────────────────────────────────────────────────
  if (loading) {
    return (
      <SafeAreaView style={styles.safe} edges={['top']}>
        <StatusBar backgroundColor={colors.header} barStyle={colors.statusBarStyle} />
        <Header navigation={navigation} colors={colors} styles={styles} onCreatePress={openCreate} />
        <View style={styles.searchWrap}>
          <View style={[styles.searchBar, { opacity: 0.5 }]}>
            <Ionicons name="search-outline" size={17} color={colors.textTertiary} style={{ marginRight: 8 }} />
            <View style={{ flex: 1, height: 14, borderRadius: 7, backgroundColor: colors.cardAccent }} />
          </View>
        </View>
        <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
          {[0, 1, 2, 3, 4].map(i => <SkeletonCard key={i} colors={colors} />)}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <StatusBar backgroundColor={colors.header} barStyle={colors.statusBarStyle} />

      <Header navigation={navigation} colors={colors} styles={styles} onCreatePress={openCreate} />

      {/* Search bar */}
      <View style={styles.searchWrap}>
        <View style={styles.searchBar}>
          <Ionicons name="search-outline" size={17} color={searchQuery ? colors.primaryAccent : colors.textTertiary} style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search clubs or categories…"
            placeholderTextColor={colors.textTertiary}
            value={searchQuery}
            onChangeText={setSearchQuery}
            returnKeyType="search"
            clearButtonMode="while-editing"
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={17} color={colors.textTertiary} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {/* Tabs */}
      <View style={styles.tabRow}>
        {[
          { key: 'all',  label: 'All Clubs' },
          { key: 'mine', label: `My Clubs${joinedIds.size > 0 ? ` (${joinedIds.size})` : ''}` },
        ].map(tab => (
          <TouchableOpacity
            key={tab.key}
            style={[styles.tab, activeTab === tab.key && styles.tabActive]}
            onPress={() => setActiveTab(tab.key)}
            activeOpacity={0.75}
          >
            <Text style={[styles.tabText, activeTab === tab.key && styles.tabTextActive]}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {/* Count row */}
      {!error && displayedClubs.length > 0 && (
        <View style={styles.countRow}>
          <Text style={styles.countText}>
            {displayedClubs.length} {displayedClubs.length === 1 ? 'club' : 'clubs'}
            {searchQuery.trim() ? ` for "${searchQuery.trim()}"` : ''}
          </Text>
        </View>
      )}

      <FlatList
        data={error ? [] : displayedClubs}
        keyExtractor={item => item._id}
        renderItem={renderClub}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primaryAction]}
            tintColor={colors.primaryAction}
            progressBackgroundColor={colors.card}
          />
        }
        ListEmptyComponent={renderEmpty}
      />

      {/* ── Create Club Bottom Sheet ───────────────────────────────────── */}
      <Modal
        visible={createVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setCreateVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalBackdrop}
          activeOpacity={1}
          onPress={() => setCreateVisible(false)}
        />
        <View style={[styles.sheet, { backgroundColor: colors.card }]}>
          {/* Handle */}
          <View style={[styles.sheetHandle, { backgroundColor: colors.inputBorder }]} />

          <Text style={styles.sheetTitle}>Create a Club</Text>
          <Text style={styles.sheetSub}>Start a new community on your campus</Text>

          <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {/* Name */}
            <Text style={styles.fieldLabel}>Club Name *</Text>
            <TextInput
              style={[styles.fieldInput, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder, color: colors.textMain }]}
              placeholder="e.g. Robotics Club"
              placeholderTextColor={colors.textTertiary}
              value={createName}
              onChangeText={setCreateName}
              maxLength={60}
            />

            {/* Description */}
            <Text style={styles.fieldLabel}>Description</Text>
            <TextInput
              style={[styles.fieldInput, styles.fieldTextarea, { backgroundColor: colors.inputBg, borderColor: colors.inputBorder, color: colors.textMain }]}
              placeholder="What is this club about?"
              placeholderTextColor={colors.textTertiary}
              value={createDesc}
              onChangeText={setCreateDesc}
              multiline
              maxLength={200}
            />

            {/* Category picker */}
            <Text style={styles.fieldLabel}>Category</Text>
            <View style={styles.categoryGrid}>
              {CATEGORIES.map(cat => {
                const active = createCategory === cat;
                const color  = getCategoryColor(cat);
                return (
                  <TouchableOpacity
                    key={cat}
                    onPress={() => setCreateCategory(cat)}
                    style={[
                      styles.catOption,
                      { borderColor: active ? color : colors.inputBorder,
                        backgroundColor: active ? color + '20' : colors.inputBg },
                    ]}
                  >
                    <Ionicons name={getCategoryIcon(cat)} size={16} color={active ? color : colors.textTertiary} />
                    <Text style={[styles.catOptionText, { color: active ? color : colors.textTertiary }]}>{cat}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Submit */}
            <TouchableOpacity
              style={[styles.submitBtn, { backgroundColor: colors.primaryAction, opacity: createLoading ? 0.7 : 1 }]}
              onPress={handleCreate}
              disabled={createLoading}
            >
              {createLoading
                ? <ActivityIndicator color={colors.textOnPrimary || '#fff'} />
                : <Text style={[styles.submitBtnText, { color: colors.textOnPrimary || '#fff' }]}>Create Club</Text>
              }
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

// ─── Header ───────────────────────────────────────────────────────────────────

const Header = ({ navigation, colors, styles, onCreatePress }) => (
  <View style={styles.header}>
    <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
      <Ionicons name="arrow-back" size={22} color={colors.textMain} />
    </TouchableOpacity>
    <View style={styles.headerCenter}>
      <Text style={styles.headerTitle}>Clubs & Community</Text>
      <Text style={styles.headerSub}>Find your people on campus</Text>
    </View>
    <TouchableOpacity onPress={onCreatePress} style={[styles.addBtn, { backgroundColor: colors.primaryAction }]}>
      <Ionicons name="add" size={22} color={colors.textOnPrimary || '#fff'} />
    </TouchableOpacity>
  </View>
);

// ─── Theme-Aware Styles ───────────────────────────────────────────────────────

const createStyles = (theme) => StyleSheet.create({
  safe: { flex: 1, backgroundColor: theme.background },

  // Header
  header: {
    flexDirection: 'row', alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'android' ? 8 : 4,
    paddingBottom: 12,
    borderBottomWidth: 1, borderBottomColor: theme.headerDivider,
    backgroundColor: theme.header,
  },
  backBtn: { width: 36, height: 36, justifyContent: 'center', alignItems: 'center' },
  addBtn:  { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center' },
  headerCenter: { flex: 1, alignItems: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '800', color: theme.textMain },
  headerSub: { fontSize: 12, color: theme.textTertiary, marginTop: 1 },

  // Search
  searchWrap: { paddingHorizontal: 16, paddingVertical: 12 },
  searchBar: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: theme.inputBg, borderRadius: 14,
    paddingHorizontal: 14, paddingVertical: 11,
    borderWidth: 1, borderColor: theme.inputBorder,
  },
  searchInput: { flex: 1, fontSize: 15, color: theme.textMain, padding: 0 },

  // Tabs
  tabRow: {
    flexDirection: 'row',
    marginHorizontal: 16, marginBottom: 4,
    backgroundColor: theme.inputBg,
    borderRadius: 12, padding: 4,
    borderWidth: 1, borderColor: theme.inputBorder,
  },
  tab: {
    flex: 1, paddingVertical: 9, borderRadius: 9,
    alignItems: 'center', justifyContent: 'center',
  },
  tabActive: { backgroundColor: theme.primaryAction },
  tabText: { fontSize: 13, fontWeight: '700', color: theme.textTertiary },
  tabTextActive: { color: theme.textOnPrimary || '#ffffff' },

  // Count
  countRow: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 2 },
  countText: { fontSize: 12, color: theme.textTertiary, fontWeight: '600' },

  // List
  list: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 40 },

  // Club card
  card: {
    flexDirection: 'row', alignItems: 'center',
    backgroundColor: theme.card,
    borderRadius: 16, borderWidth: 1,
    marginBottom: 12, overflow: 'hidden',
    shadowColor: theme.textMain,
    shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.06, shadowRadius: 6, elevation: 3,
  },
  accentBar: { width: 4, alignSelf: 'stretch' },
  iconWrap: {
    width: 52, height: 52, borderRadius: 16,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, marginLeft: 12, marginRight: 12,
    flexShrink: 0,
  },
  cardBody: { flex: 1, paddingVertical: 14, paddingRight: 4 },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  clubName: { fontSize: 15, fontWeight: '800', color: theme.textMain, flex: 1 },
  clubDesc: { fontSize: 13, color: theme.textSub, lineHeight: 18, marginBottom: 8 },

  cardMeta: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  metaChip: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 12, color: theme.textTertiary, fontWeight: '500' },
  categoryChip: {
    borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2,
    borderWidth: 1,
  },
  categoryText: { fontSize: 11, fontWeight: '700' },

  // Join button
  joinBtn: {
    marginRight: 12, paddingHorizontal: 14, paddingVertical: 7,
    borderRadius: 10, borderWidth: 1,
    minWidth: 60, alignItems: 'center', justifyContent: 'center',
    flexShrink: 0,
  },
  joinBtnText: { fontSize: 13, fontWeight: '700' },

  // Empty / Error states
  emptyBox: {
    alignItems: 'center', paddingTop: 64,
    paddingHorizontal: 36, paddingBottom: 40,
  },
  emptyTitle: { fontSize: 20, fontWeight: '800', color: theme.textMain, marginTop: 16, marginBottom: 6 },
  emptySub: { fontSize: 14, color: theme.textSub, textAlign: 'center', lineHeight: 20, marginBottom: 20 },

  retryBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    backgroundColor: theme.primaryAction,
    paddingVertical: 12, paddingHorizontal: 28, borderRadius: 12,
  },
  retryBtnText: { color: theme.textOnPrimary || '#ffffff', fontWeight: '700', fontSize: 15 },

  clearSearchBtn: {
    paddingVertical: 10, paddingHorizontal: 24,
    borderRadius: 10, borderWidth: 1, borderColor: theme.inputBorder,
    backgroundColor: theme.inputBg,
  },
  clearSearchText: { fontSize: 14, fontWeight: '700', color: theme.textSub },

  // Create sheet
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)' },
  sheet: {
    borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 12, paddingBottom: 36,
    maxHeight: '88%',
    shadowColor: '#000', shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.3, shadowRadius: 12, elevation: 20,
  },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 18 },
  sheetTitle:  { fontSize: 20, fontWeight: '800', color: theme.textMain, marginBottom: 4 },
  sheetSub:    { fontSize: 13, color: theme.textTertiary, marginBottom: 20 },

  fieldLabel: { fontSize: 13, fontWeight: '700', color: theme.textSub, marginBottom: 6, marginTop: 4 },
  fieldInput: {
    borderRadius: 12, borderWidth: 1,
    paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 15, marginBottom: 16,
  },
  fieldTextarea: { height: 90, textAlignVertical: 'top' },

  categoryGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 24 },
  catOption: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingHorizontal: 12, paddingVertical: 8,
    borderRadius: 10, borderWidth: 1,
  },
  catOptionText: { fontSize: 13, fontWeight: '600' },

  submitBtn: {
    borderRadius: 14, paddingVertical: 15,
    alignItems: 'center', marginTop: 4,
  },
  submitBtnText: { fontSize: 16, fontWeight: '800' },
});

export default ClubsCommunityScreen;
