import {useContext} from 'react';
import {AuthContext} from './AuthContext';
import {useAdmin} from './AdminContext';
import {useArtistAuth} from './ArtistContext';
import {useEventAuth} from './EventContext';
import {useOrganizerAdmin} from './OrganizerAdminContext';
import {usePatronAuth} from './PatronContext';
import {usePrideAuth} from './PrideAuthContext';
import {contactProfile} from './marketContactProfiles';
// Same unconditional provider hooks as KaraoverseChat. Mount below those providers.
export default function useMarketContactProfiles(){
 const host=useContext(AuthContext),admin=useAdmin(),artist=useArtistAuth(),venue=useEventAuth(),organizer=useOrganizerAdmin(),patron=usePatronAuth(),pride=usePrideAuth();
 return [
 contactProfile('patron','Patron',patron,['token','patronToken','patron_token','authToken'],patron?.patron||patron?.user),
 contactProfile('host','Host / DJ',host,['authToken','token','hostToken'],host?.host||host?.user),
 contactProfile('artist','Artist',artist,['artistToken','token','authToken'],artist?.artist||artist?.user),
 contactProfile('venue','Venue',venue,['eventToken','eventHostToken','token','authToken'],venue?.eventHost||venue?.user),
 contactProfile('organizer','Organizer',organizer,['token','organizerToken','authToken'],organizer?.organizer),
 contactProfile('pride',pride?.isStaff?'Pride staff':'Pride admin',pride,['token','prideToken','prideAdminToken','authToken'],pride?.user),
 contactProfile('admin','Admin',admin,['adminToken','token','authToken'],admin?.admin||admin?.user),
 ].filter(Boolean);
}
