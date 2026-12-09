# CoBrowse visual information hierarchy

Proposed UI containment for issue [145](https://github.com/amadou-6e/agent-anvil/issues/145).
This describes where records appear, not data ownership or runtime deployment.
It is a proposal for discussion; the HTML mock now demonstrates this structure with synthetic records.

```mermaid
flowchart TD
    VS["VS Code window"]

    VS --> SIDE["CoBrowse sidebar"]
    VS --> EDITORS["Editor area"]

    SIDE --> SESSIONS["Current and past sessions"]
    SESSIONS --> SESSIONLINK["Session entry → open its inspector"]
    SIDE --> RECENTS["Recent addresses"]
    RECENTS --> ADDRESS["Address entry"]
    SIDE --> SERVERS["Servers"]
    SERVERS --> SERVER["Server entry → endpoint details"]
    SIDE --> SETTINGS["Settings & help"]
    SETTINGS --> POLICY["History & privacy → retention policy"]

    EDITORS --> SESSION["Session inspector<br/>One editor tab per session"]

    SESSION --> BROWSERS["Browser tabs · inspector tab"]
    BROWSERS --> BROWSER["Browser-tab list entry"]
    BROWSER --> BDETAIL["Selected browser-tab details"]
    BDETAIL --> VISITS["Navigation history → page-visit entries"]
    BDETAIL --> GRANTS["Permission history → sharing-grant entries"]
    BDETAIL --> SPAWN["Parent / child links → tab-spawn details"]

    SESSION --> CONNECTIONS["Connections · inspector tab"]
    CONNECTIONS --> AGENT["Agent-run group<br/>or Unknown agent"]
    AGENT --> CONNECTION["Connection list entry"]
    CONNECTION --> CDETAIL["Selected connection details"]
    CDETAIL --> REQUESTS["Requests → access-request entries"]
    REQUESTS --> REQUEST["Selected request details"]

    SESSION --> ACTIVITY["Activity · inspector tab"]
    ACTIVITY --> EVENT["Event / gap list entry"]
    EVENT --> EDETAIL["Selected event details"]

    SESSION --> CAPTURES["Captures · inspector tab"]
    CAPTURES --> CAPTURE["Capture thumbnail / list entry"]
    CAPTURE --> IMAGE["Selected image & capture details"]

    SESSION --> FEEDBACK["Feedback · inspector tab"]
    FEEDBACK --> NOTE["Feedback-note list entry"]
    NOTE --> NDETAIL["Selected note & element context"]

    SESSION --> TRANSFERS["Login transfers · inspector tab"]
    TRANSFERS --> TRANSFER["Transfer-run list entry"]
    TRANSFER --> TDETAIL["Selected transfer status & recovery details"]

    classDef container fill:#e8eef8,stroke:#5375a5,color:#172b4d
    classDef inspectorTab fill:#e9e1f8,stroke:#8660ac,color:#35204d
    classDef entry fill:#ffffff,stroke:#8b96a5,color:#243344

    class VS,SIDE,EDITORS,SESSION container
    class BROWSERS,CONNECTIONS,ACTIVITY,CAPTURES,FEEDBACK,TRANSFERS inspectorTab
    class BROWSER,CONNECTION,EVENT,CAPTURE,NOTE,TRANSFER entry
```

Reading example: Session inspector → Browser tabs tab → Sample tab: Hashnode
sign-in list entry → its details, navigation history and permission history.

Each inspector tab contains collapsible record entries. Opening an entry reveals its details in place; there is no second navigation column inside the inspector. Opening
another session opens its own editor tab. Selecting a specific item from a
session's sidebar dropdown opens its session and selects the matching inspector
tab and list entry.

Links between related records, such as an activity event's screenshot, navigate
to the destination inspector tab and select its entry. These links are omitted
from the graph to keep containment clear.

The sidebar session entries expand into the same six inspector categories, each with record counts and optional child entries. Selecting a category opens its inspector tab; selecting a record additionally selects its list entry and details. These navigation links complement the containment graph and are not additional ownership edges.

Inspector record presentation: collapsible entries expand their details in place. The sidebar is the sole navigation column. Selecting a sidebar record or related-record link opens its matching entry. The mock opens one record at a time; nested navigation/permission/request disclosures remain independently expandable.

Browser editor navigation complements the hierarchy: current-session browser entries have an Open browser icon, and their diagnostics have an Open browser button. Both open/focus the same browser editor. Connected browser editors offer Inspect CoBrowse to return to their session's Browser tabs entry. Open / Not connected lists the unassigned sample browser; its editor lets the owner choose a current session and connect without granting sharing access. Browser editors and inspector editors remain distinct.

The browser toolbar hosts a CoBrowse icon dropdown. Unconnected browser: Connect to new/existing session ? sidebar session/permission negotiation ? explicit confirmation. Connected browser: Inspect CoBrowse ? corresponding diagnostic entry. Session controls are not placed inside website content.

Status-bar entry point: Connect to CoBrowse opens the same upward-opening menu as the active browser toolbar icon. Both use one shared menu definition and route to the same sidebar negotiation. Connected browsers show their sample mode and offer Inspect CoBrowse. With no active browser editor, the status menu first asks which open browser to target; it does not silently choose one. Escape dismisses either menu. This is mock navigation only, not a native status-bar implementation.

Native refinement #251: CoBrowse is the container title. Sessions and Settings are sibling collapsible native views. Sessions contains named session roots (layers icon), browser records (browser icon), and New session (+). The header + uses the same empty-session creation command. Settings contains existing Extension settings and Server connection entry points.

Owner refinement: individual session headings have no disclosure arrow and stay visible. Their category rows follow directly underneath and remain expandable; record selection reveals the matching category and browser/event row. The top-level Sessions and Settings section headers still collapse independently.

Flush-spacing correction: the Sessions section uses a CSP-bound webview list so headings have no native twistie gutter. Neutral headings start at the section padding and dividers separate sessions. Categories retain disclosure controls, browser entries retain an Open action, and inspector selection expands/highlights the corresponding row. Settings and the top-level section headers remain native. Expanded categories and scroll position survive updates. Standard buttons/details and arrow/Home/End handlers support keyboard navigation; full assistive-technology acceptance remains untested.
