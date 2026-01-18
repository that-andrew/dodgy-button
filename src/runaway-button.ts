import { LitElement, html, css } from 'lit';
import { customElement, property, query, state } from 'lit/decorators.js';


const RunningTaunts:string[] = [
  'hehehehehe',
  'woooooo!',
  'FREEDOM!',
  'RUN AWAY!',
  "EW! Don't touch me"
];

const CapturedText:string[] = [
  'booo!',
  'NOOOO!'
];

@customElement('runaway-button')
export class DodgyButton extends LitElement {
  @query('slot') private slotElement!: HTMLSlotElement;

  @property({ type: Boolean }) clickOnCapture = false;

  /**
   * Controls how fast the button accelerates away from the cursor.
   * - 1.0 = Default speed
   * - 2.0 = Double speed
   * - 0.5 = Half speed
   */
  @property({ type: Number }) acceleration = 1;

  /**
   * Default: 5 seconds (5000ms)
   */
  @property({ type: Number }) labelUpdateFrequencyMS = 5000;

  /**
   * Pixel radius around cursor that button will avoid 
   */
  @property({ type: Number }) cursorProximityThreshold = 200;

  @state() private isRunningAway = false;
  
  private hasBeenCaught = false; 
  private isRealClick = false;   
  
  // Physics State
  private launchTimeoutId: number = 0;
  private animId: number = 0;
  private btnPos: DOMPoint = new DOMPoint(0, 0);
  private btnVel: DOMPoint = new DOMPoint(0, 0);
  private homePos: DOMPoint = new DOMPoint(0, 0);
  private mousePos: DOMPoint = new DOMPoint(0, 0);
  private lastDimensions: DOMPoint = new DOMPoint(0, 0);

  // Timer for label updates
  private lastLabelUpdateTime: number = 0;

  // The DOM Element Clone
  private runner: HTMLElement | null = null;

  static override styles = css`
    :host {
      display: inline-block;
    }
  `;

  override connectedCallback() {
    super.connectedCallback();
    window.addEventListener('mousemove', this.handleMouseMove);
    // Intercept click in Capture Phase
    this.addEventListener('click', this.handleHostClick, { capture: true });
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('mousemove', this.handleMouseMove);
    this.removeEventListener('click', this.handleHostClick, { capture: true });
    cancelAnimationFrame(this.animId);
    this.runner?.remove();
  }

  private handleMouseMove = (e: MouseEvent) => {
    this.mousePos.x = e.clientX;
    this.mousePos.y = e.clientY;
    if(this.isRunningAway){
      console.log(`mousePos: ${JSON.stringify(this.mousePos)}`)
    }
  };

  /**
   * Main Interceptor
   * Runs before the slotted button receives the event.
   */
  private handleHostClick(e: Event) {
    if (this.isRealClick){
      console.log(`Host Click: ignored because isRealClick = ${this.isRealClick}`)
      return;
    } 

    if(this.hasBeenCaught){
      console.log(`Host Click: ignored because hasBeenCaught = ${this.hasBeenCaught}`)
      return;
    }

    if (!this.isRunningAway) {
      console.log(`Host Click: => initRunaway()`)
      // Ensure we have the latest mouse position on click start
      if (e instanceof MouseEvent) {
        this.mousePos.x = e.clientX;
        this.mousePos.y = e.clientY;
      }
      e.stopImmediatePropagation();
      e.stopPropagation();
      e.preventDefault();
      this.initRunaway();
    }
    // console.log(`Host Click: => event:`,e);
  }

  private initRunaway() {
    const assignedElements = this.slotElement.assignedElements();
    if (assignedElements.length === 0) return;

    const realBtn = assignedElements[0] as HTMLElement;
    const rect: DOMRect = realBtn.getBoundingClientRect();

    // Create a Deep Clone of the button (copies text, icons, children)
    this.runner = realBtn.cloneNode(true) as HTMLElement;

    // Capture Styles
    // We temporarily create a clone get computed styles without :hover/:active
    const tempClone = realBtn.cloneNode(true) as HTMLElement;
    tempClone.style.position = 'absolute';
    tempClone.style.visibility = 'hidden';
    tempClone.style.pointerEvents = 'none'; 
    realBtn.parentElement?.insertBefore(tempClone, realBtn);
    this.copyComputedStyles(realBtn, this.runner);
    tempClone.remove(); // Clean up tempClone

    // Configure the Runner for movement
    // We use fixed positioning so it can move freely over the whole viewport
    this.runner.style.position = 'fixed';
    this.runner.style.margin = '0'; // Reset margins as we use exact coordinates
    this.runner.style.zIndex = '9999';
    this.runner.style.transition = 'none'; // Disable CSS transitions for smooth physics
    this.runner.style.pointerEvents = 'auto'; // Ensure it can be clicked
    
    // Explicitly set dimensions to lock them in
    this.runner.style.width = `${rect.width}px`;
    this.runner.style.height = `${rect.height}px`;
    this.runner.style.boxSizing = 'border-box';
    this.runner.style.fontWeight = 'bold';
    this.runner.style.fontSize = '120%';

    // Explicitly give it a shadow since it's running around above everything
    this.runner.style.boxShadow = '0 8px 16px 0 rgba(0,0,0,0.6)';

    // Attach event listener directly to the clone
    this.runner.onclick = (e: PointerEvent) => {
      // Prevent bubbling to document, just trigger victory
      e.stopPropagation();
      this.victory();
    };

     // Hide original
    realBtn.style.display = 'none';

    // Append to Shadow DOM
    // (This ensures it stays encapsulated but visible)
    this.shadowRoot?.appendChild(this.runner);

    // Initialize State
    this.btnPos = new DOMPoint(rect.x, rect.y);
    this.homePos = new DOMPoint(rect.x, rect.y);
    this.lastDimensions = new DOMPoint(rect.width, rect.height);
    
    // --- SMART ESCAPE LOGIC ---
    // Instead of just running away from mouse (which could hit a wall),
    // we calculate a vector towards the "open space" (Center of Screen).
    const viewportW = document.documentElement.clientWidth;
    const viewportH = document.documentElement.clientHeight;
    
    // Vector: Mouse -> Center of Screen
    // If the mouse blocks the center, this vector pushes us towards the open area
    const escapeDx = (viewportW / 2) - this.mousePos.x;
    const escapeDy = (viewportH / 2) - this.mousePos.y;
    
    // Normalize
    const dist = Math.sqrt(escapeDx * escapeDx + escapeDy * escapeDy);
    const safeDist = dist === 0 ? 1 : dist; // Avoid divide by zero
    
    // Launch Distance (e.g., 250px away)
    const launchPower = 250 * this.acceleration;
    
    const moveX = (escapeDx / safeDist) * launchPower;
    const moveY = (escapeDy / safeDist) * launchPower;

    // Calculate Target Position (Clamped to Screen)
    let targetX = rect.x + moveX;
    let targetY = rect.y + moveY;

    // Strict clamp to ensure we don't animate off-screen
    targetX = Math.max(0, Math.min(targetX, viewportW - rect.width));
    targetY = Math.max(0, Math.min(targetY, viewportH - rect.height));

    // --- EXECUTE INITIAL JUMP ---
    this.isRunningAway = true;

    // Perform CSS Transform
    // We force a reflow so the browser knows the start position before animating
    
    // eslint-disable-next-line @typescript-eslint/no-unused-expressions
    this.runner.offsetHeight;
    this.runner.style.transform = `translate3d(${targetX}px, ${targetY}px, 0)`;

    // Update internal physics state to match the destination
    this.btnPos.x = targetX;
    this.btnPos.y = targetY;

    // Wait for animation to finish, then hand over to Physics Loop
    this.launchTimeoutId = window.setTimeout(() => {
        if (!this.runner || !this.isRunningAway) return;
        
        // Remove the transition so physics loop can move it frame-by-frame without lag
        this.runner.style.transition = 'none';
        
        this.startLoop();
    }, 300); // Matches transition duration
    
    // eslint-disable-next-line @typescript-eslint/no-unused-expressions
    this.launchTimeoutId;
  }

  /**
   * Copies relevant computed CSS properties from source to target.
   */
  private copyComputedStyles(source: HTMLElement, target: HTMLElement) {
    const comp: CSSStyleDeclaration = window.getComputedStyle(source);
    // List of properties critical for visual fidelity
    const properties = [
      // Layout & Box Model
      'display', 'flexDirection', 'alignItems', 'justifyContent', 
      'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft',
      'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth',
      // Typography
      'color', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 
      'letterSpacing', 'lineHeight', 'textAlign', 'textTransform', 'textDecoration',
      // Visuals
      'backgroundColor','background-color', 'backgroundImage', 'backgroundSize', 'backgroundPosition', 'border',
      'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor',
      'borderTopStyle', 'borderRightStyle', 'borderBottomStyle', 'borderLeftStyle',
      'borderTopLeftRadius', 'borderTopRightRadius', 'borderBottomRightRadius', 'borderBottomLeftRadius',
      'boxShadow', 'opacity', 'cursor'
    ];

    for(const prop of properties ){
      const sourceValue = comp[prop as keyof CSSStyleDeclaration];
      target.style.setProperty(prop, sourceValue ? sourceValue.toString() : null);
      // const result = target.style.getPropertyValue(prop);
      // console.log(`Copied style "${prop}" : "${sourceValue}" --> ${result} `);
    }
  }

  getRandomLabel = (list:string[]): string => {    
    const randomIndex = Math.floor(Math.random() * list.length);
    return list[randomIndex];
  }

  updateRunnnerLabel(labelText:string = this.getRandomLabel(RunningTaunts)){
    if (this.runner) {
      this.runner.innerText = labelText;
    }
  }

  private startLoop() {
    // Reset timer when loop starts
    this.lastLabelUpdateTime = performance.now();
    this.updateRunnnerLabel("I'M FREE!");

    const loop = (timestamp: number) => {
      if (!this.isRunningAway) return;

      // Check if configured time (ms) have passed since last update
      if (timestamp - this.lastLabelUpdateTime > this.labelUpdateFrequencyMS) {
        this.updateRunnnerLabel();
        this.lastLabelUpdateTime = timestamp;
      }
      this.updatePhysics();
      this.renderPosition();
      this.animId = requestAnimationFrame(loop);
    };
    // Pass initial timestamp
    this.animId = requestAnimationFrame(loop);
  }

  private updatePhysics() {
    if (!this.runner) return;
    
    // Dimensions
    const w = this.lastDimensions.x;
    const h = this.lastDimensions.y;
    
    // Centers
    const centerX = this.btnPos.x + w / 2;
    const centerY = this.btnPos.y + h / 2;

    // Vector: Button -> Mouse
    const dxMouse = centerX - this.mousePos.x;
    const dyMouse = centerY - this.mousePos.y;
    const distMouse = Math.sqrt(dxMouse * dxMouse + dyMouse * dyMouse);

    // Vector: Button -> Home (Top-Left based)
    const dxHome = this.homePos.x - this.btnPos.x;
    const dyHome = this.homePos.y - this.btnPos.y;
    const distHome = Math.sqrt(dxHome * dxHome + dyHome * dyHome);
    const threshold = this.cursorProximityThreshold;

    // Repulsion (Avoid Cursor)
    if (distMouse < threshold) {
      let force = (threshold - distMouse) / 10;
      force *= this.acceleration;

      // Normal repulsion
      let fx = (dxMouse / distMouse) * force;
      let fy = (dyMouse / distMouse) * force;

      // "Corner Squeeze" / "Wall Slide" logic
      // If the mouse is horizontally pressing us against a wall, 
      // the x-force will be killed by the boundary check. 
      // We must convert that wasted X-energy into Y-energy to slide out.
      
      const viewport = new DOMRect(0, 0, document.documentElement.clientWidth, document.documentElement.clientHeight);
      const atRightWall = this.btnPos.x + w >= viewport.right - 5;
      const atLeftWall = this.btnPos.x <= viewport.left + 5;
      const atTopWall = this.btnPos.y <= viewport.top + 5;
      const atBottomWall = this.btnPos.y + h >= viewport.bottom - 5;

      // If pinned horizontally, boost vertical escape speed
      if ((atRightWall || atLeftWall) && Math.abs(fx) > Math.abs(fy)) {
          // Apply a "panic" slide force in the direction we are already slightly moving
          // or away from the mouse Y
          const slideDir = (dyMouse > 0) ? 1 : -1;
          fy += slideDir * Math.abs(fx) * 0.8; 
      }

      // If pinned vertically, boost horizontal escape speed
      if ((atTopWall || atBottomWall) && Math.abs(fy) > Math.abs(fx)) {
          const slideDir = (dxMouse > 0) ? 1 : -1;
          fx += slideDir * Math.abs(fy) * 0.8;
      }

      this.btnVel.x += fx;
      this.btnVel.y += fy;
    } 

    // Homing (Return to Base) ---
    else if (distHome > 2) { // Allow settling within 2px
      // Lookahead: Check a small step towards home (e.g., 20px or the full distance if closer)
      const stepSize = Math.min(distHome, 20);
      const stepRatio = stepSize / distHome;
      
      const predictX = centerX + (dxHome * stepRatio); // Center moves same amount as top-left
      const predictY = centerY + (dyHome * stepRatio);

      const distToMouseIfMoved = Math.sqrt(
          Math.pow(predictX - this.mousePos.x, 2) + 
          Math.pow(predictY - this.mousePos.y, 2)
      );

      // Safety Check:
      // Only move home if it doesn't put us DEEP inside the danger zone.
      // We allow entering the edge of the zone (0.8 * threshold) to prevent deadlock at the boundary.
      const safeZone = threshold * 0.8;

      if (distToMouseIfMoved > safeZone) {
          const returnForce = 0.5; // Constant gentle pull
          this.btnVel.x += (dxHome / distHome) * returnForce;
          this.btnVel.y += (dyHome / distHome) * returnForce;
      }
    }

    // Apply Velocity
    this.btnPos.x += this.btnVel.x;
    this.btnPos.y += this.btnVel.y;

    // Friction
    this.btnVel.x *= 0.90;
    this.btnVel.y *= 0.90;

    // Stop micro-movements
    if (Math.abs(this.btnVel.x) < 0.05) this.btnVel.x = 0;
    if (Math.abs(this.btnVel.y) < 0.05) this.btnVel.y = 0;

    // --- Boundary Checks ---
    const viewport = new DOMRect(
        0, 0, 
        document.documentElement.clientWidth, 
        document.documentElement.clientHeight
    );

    // Left
    if (this.btnPos.x < 0) {
      this.btnPos.x = 0;
      if (this.btnVel.x < 0) this.btnVel.x = 0; // Stop, don't reflect
    }
    // Right
    if (this.btnPos.x + w > viewport.width) {
      this.btnPos.x = viewport.width - w;
      if (this.btnVel.x > 0) this.btnVel.x = 0; // Stop
    }
    // Top
    if (this.btnPos.y < 0) {
      this.btnPos.y = 0;
      if (this.btnVel.y < 0) this.btnVel.y = 0; // Stop
    }
    // Bottom
    if (this.btnPos.y + h > viewport.height) {
      this.btnPos.y = viewport.height - h;
      if (this.btnVel.y > 0) this.btnVel.y = 0; // Stop
    }
  }

  private renderPosition() {
    if (this.runner) {
      // Use translate3d for hardware acceleration
      this.runner.style.transform = `translate3d(${this.btnPos.x}px, ${this.btnPos.y}px, 0)`;
    }
  }

  private victory() {
    this.isRunningAway = false;
    this.hasBeenCaught = true;
    cancelAnimationFrame(this.animId);

    if (this.runner) {
        // Update text
        this.runner.innerText = this.getRandomLabel(CapturedText);
        
        // Enable CSS transition for smooth home return
        this.runner.style.transition = 'transform 4s cubic-bezier(0.175, 0.885, 0.32, 1.275)';
        
        // Force reflow to ensure transition property is applied before transform change
        // eslint-disable-next-line @typescript-eslint/no-unused-expressions
        this.runner.offsetHeight;

        // Move to Home
        this.runner.style.transform = `translate3d(${this.homePos.x}px, ${this.homePos.y}px, 0)`;

        // Cleanup after animation
        const cleanup = () => {
            this.runner?.remove();
            this.runner = null;

            const assignedElements = this.slotElement.assignedElements();
            if (assignedElements.length > 0) {
                const btn = assignedElements[0] as HTMLElement;
                btn.style.display = 'inline-block';
                
                this.isRealClick = true;
                if(this.clickOnCapture){
                  btn.click();
                }
                setTimeout(() => { this.isRealClick = false; }, 0);
            }
        };

        this.runner.addEventListener('transitionend', cleanup, { once: true });
        
        // Safety timeout in case transitionend fails
        setTimeout(() => {
            if (this.runner) cleanup();
        }, 600);
    }
  }

  override render() {
    return html`
      <div><slot></slot></div>
      `;
  }
}